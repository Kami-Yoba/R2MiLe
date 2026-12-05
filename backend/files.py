import os
import uuid

import requests
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from starlette.concurrency import run_in_threadpool

from core import db, now, new_id, current_member, log

router = APIRouter(prefix="/api")
STORAGE_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
STORAGE_URL = STORAGE_BASE.rstrip("/") + "/objstore/api/v1/storage"
APP = "r2mile"
MAX_BYTES = 10 * 1024 * 1024
IMAGES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
DOCS = {**IMAGES, "application/pdf": "pdf"}
PURPOSES = {"product_photo": IMAGES, "supplier_licence": DOCS, "business_doc": DOCS, "inspection_report": DOCS,
            "order_document": DOCS}
_key = None


def init_storage(force: bool = False):
    global _key
    if _key and not force:
        return _key
    r = requests.post(f"{STORAGE_URL}/init", json={"emergent_key": os.environ.get("EMERGENT_LLM_KEY")}, timeout=30)
    r.raise_for_status()
    _key = r.json()["storage_key"]
    return _key


def _req(method, path, **kw):
    import time
    last = None
    for attempt in range(3):
        try:
            r = requests.request(method, f"{STORAGE_URL}/objects/{path}",
                                 headers={"X-Storage-Key": init_storage(attempt > 0 and last == 404), **kw.pop("extra", {})}, **kw)
        except requests.RequestException:
            last = None
            time.sleep(1 + attempt)
            continue
        last = r.status_code
        if r.status_code == 404 and attempt == 0 or r.status_code >= 500:
            time.sleep(0 if r.status_code == 404 else 1 + attempt)
            continue
        r.raise_for_status()
        return r
    raise RuntimeError(f"storage {method} failed ({last})")


def _put(path, data, ctype):
    return _req("PUT", path, extra={"Content-Type": ctype}, data=data, timeout=120).json()


def _get(path):
    return _req("GET", path, timeout=60).content


async def _order_party(order_id, member):
    o = await db.orders.find_one({"id": order_id}, {"_id": 0, "buyer_id": 1, "supplier_id": 1})
    if not o:
        return False
    if o["buyer_id"] == member["user_id"]:
        return True
    sup = await db.suppliers.find_one({"user_id": member["user_id"]}, {"_id": 0, "id": 1})
    return bool(sup and sup["id"] == o["supplier_id"])


@router.post("/files")
async def upload(file: UploadFile = File(...), purpose: str = Form(...), order_id: str = Form(""),
                 member: dict = Depends(current_member)):
    allowed = PURPOSES.get(purpose)
    if not allowed:
        raise HTTPException(400, "Unknown upload purpose")
    if purpose in ("product_photo", "supplier_licence", "inspection_report") and member["role"] != "supplier":
        raise HTTPException(403, "Only suppliers can upload this document")
    if order_id and not await _order_party(order_id, member):
        raise HTTPException(404, "Not found")
    ctype = (file.content_type or "").lower()
    if ctype not in allowed:
        raise HTTPException(400, f"File type not allowed. Use: {', '.join(sorted(set(allowed.values())))}")
    data = await file.read()
    if not data or len(data) > MAX_BYTES:
        raise HTTPException(400, "File must be between 1 byte and 10 MB")
    path = f"{APP}/{purpose}/{member['user_id']}/{uuid.uuid4().hex}.{allowed[ctype]}"
    try:
        res = await run_in_threadpool(_put, path, data, ctype)
    except Exception as exc:
        log.error("upload failed: %s", exc)
        raise HTTPException(502, "Upload failed, please try again")
    doc = {"id": new_id("f_"), "storage_path": res["path"], "owner_id": member["user_id"], "purpose": purpose,
           "order_id": order_id or None, "public": purpose == "product_photo", "content_type": ctype,
           "name": (file.filename or "file")[:120], "size": len(data), "is_deleted": False, "created_at": now()}
    await db.files.insert_one(dict(doc))
    return {"id": doc["id"], "name": doc["name"], "url": f"/api/files/{doc['id']}", "content_type": ctype, "size": doc["size"]}


async def _serve(rec):
    try:
        data = await run_in_threadpool(_get, rec["storage_path"])
    except Exception:
        raise HTTPException(502, "File temporarily unavailable")
    return Response(data, media_type=rec["content_type"], headers={"Cache-Control": "private, max-age=3600",
                    "Content-Disposition": f'inline; filename="{rec["name"]}"'})


@router.get("/files/{fid}")
async def public_file(fid: str):
    rec = await db.files.find_one({"id": fid, "is_deleted": False, "public": True}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Not found")
    return await _serve(rec)


@router.get("/files/{fid}/private")
async def private_file(fid: str, member: dict = Depends(current_member)):
    rec = await db.files.find_one({"id": fid, "is_deleted": False}, {"_id": 0})
    if not rec:
        raise HTTPException(404, "Not found")
    ok = member["role"] == "admin" or rec["owner_id"] == member["user_id"] or rec["public"] \
        or (rec.get("order_id") and await _order_party(rec["order_id"], member))
    if not ok:
        raise HTTPException(404, "Not found")
    return await _serve(rec)


async def owned_files(ids: list[str], member: dict, purpose: str) -> list[dict]:
    """Resolve file ids the caller uploaded for this purpose into stored references."""
    if not ids:
        return []
    recs = await db.files.find({"id": {"$in": ids}, "owner_id": member["user_id"], "purpose": purpose, "is_deleted": False},
                               {"_id": 0, "id": 1, "name": 1, "content_type": 1}).to_list(50)
    if len(recs) != len(set(ids)):
        raise HTTPException(400, "Unknown file reference")
    return recs
