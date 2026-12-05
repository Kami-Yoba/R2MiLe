from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core import db, now, new_id, require_role, get_settings, mask_contacts, CURRENCIES
from files import owned_files
from pricing import INCOTERMS

router = APIRouter(prefix="/api/supplier")
supplier_only = require_role("supplier")
FULFIL = ["in_production", "ready_to_ship", "shipped", "in_transit", "customs_clearance", "delivered"]


async def my_supplier(member: dict = Depends(supplier_only)) -> dict:
    s = await db.suppliers.find_one({"user_id": member["user_id"]}, {"_id": 0})
    if not s:
        raise HTTPException(404, "Supplier profile not found")
    return s


def _verified(s):
    if s.get("marketplace_verification") != "verified":
        raise HTTPException(403, "Your supplier account must be verified first")


@router.get("/me")
async def me(s: dict = Depends(my_supplier)):
    return s


class PayoutAccount(BaseModel):
    beneficiary: str
    bank_name: str
    account: str
    swift: str = ""
    currency: str
    country: str


class SupplierProfileIn(BaseModel):
    region: str | None = None
    years: int | None = None
    certifications: list[str] | None = None
    payout_account: PayoutAccount | None = None


@router.put("/me")
async def update_me(body: SupplierProfileIn, s: dict = Depends(my_supplier)):
    upd = {k: v for k, v in body.model_dump().items() if v is not None}
    if "payout_account" in upd:
        if upd["payout_account"]["currency"] not in ("EUR", "USD", "CNY", "GBP"):
            raise HTTPException(400, "Unsupported payout currency")
        upd["payment_verification"] = "pending"
        upd["payout_eligible"] = False
    await db.suppliers.update_one({"id": s["id"]}, {"$set": upd})
    return {"ok": True}


class SupplierVerifyIn(BaseModel):
    business_license: str = Field(min_length=2)
    export_license: str = ""
    documents: list[str] = []
    note: str = ""


@router.post("/verification")
async def submit_verification(body: SupplierVerifyIn, s: dict = Depends(my_supplier), member: dict = Depends(supplier_only)):
    if s["marketplace_verification"] == "verified":
        raise HTTPException(409, "Already verified")
    docs = await owned_files(body.documents, member, "supplier_licence")
    if not docs:
        raise HTTPException(400, "Upload at least one licence or registration document")
    await db.suppliers.update_one({"id": s["id"]}, {"$set": {"marketplace_verification": "pending",
                                  "verification_submission": {**body.model_dump(), "documents": docs, "submitted_at": now()}}})
    return {"ok": True}


class Tier(BaseModel):
    min_qty: int = Field(ge=1)
    unit_price: float = Field(gt=0)


class ShipOpt(BaseModel):
    mode: str
    origin: str
    incoterm: str
    transit_min: int = Field(ge=0)
    transit_max: int = Field(ge=0)
    cost_per_kg: float = Field(ge=0)
    min_charge: float = 0
    destinations: list[str]


class ProductIn(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    category: str
    description: str = Field(min_length=10, max_length=6000)
    currency: str
    moq: int = Field(ge=1)
    tiers: list[Tier] = Field(min_length=1)
    lead_time_days: int = Field(ge=0)
    unit_weight_kg: float = Field(gt=0)
    unit_volume_cbm: float = Field(ge=0)
    hs_code: str = ""
    images: list[str] = []
    shipping_options: list[ShipOpt] = Field(min_length=1)
    condition: str = "new"
    grade: str = "new_sealed"
    brand: str = ""
    model: str = ""
    warranty: str = ""
    condition_notes: str = ""
    attributes: dict[str, str] = {}


GRADES = {"new": {"new_sealed", "A+", "A"}, "used": {"A+", "A"}, "refurbished": {"certified_refurbished"}}


def _validate(body: ProductIn):
    if body.currency not in CURRENCIES:
        raise HTTPException(400, "Unsupported currency")
    for o in body.shipping_options:
        if o.mode not in ("air", "sea", "rail", "road", "express", "multimodal") or o.incoterm not in INCOTERMS:
            raise HTTPException(400, "Invalid shipping mode or Incoterm")
    if body.grade not in GRADES.get(body.condition, set()):
        raise HTTPException(400, "Grade does not match condition (used: A+/A, refurbished: certified refurbished)")
    if body.condition != "new" and (len(body.condition_notes.strip()) < 10 or len(body.images) < 2):
        raise HTTPException(400, "Used/refurbished items need a condition report (defects disclosed) and at least 2 photos")
    d = body.model_dump()
    d["verification_level"] = "supplier_declared"
    d["description"] = mask_contacts(d["description"])
    d["shipping_options"] = [{"id": new_id("sh_"), **o} for o in d["shipping_options"]]
    d["tiers"] = sorted(d["tiers"], key=lambda t: t["min_qty"])
    return d


async def _check_images(images, member, existing=()):
    ids = [u.rsplit("/", 1)[-1] for u in images if u.startswith("/api/files/") and u not in existing]
    if any(not (u.startswith("/api/files/") or u in existing) for u in images):
        raise HTTPException(400, "Upload product photos instead of linking external images")
    await owned_files(ids, member, "product_photo")


@router.get("/products")
async def my_products(s: dict = Depends(my_supplier)):
    return await db.products.find({"supplier_id": s["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)


@router.post("/products")
async def create_product(body: ProductIn, s: dict = Depends(my_supplier), member: dict = Depends(supplier_only)):
    _verified(s)
    await _check_images(body.images, member)
    settings = await get_settings()
    p = {"id": new_id("prd_"), "supplier_id": s["id"], **_validate(body), "is_sample": False,
         "status": "approved" if settings.get("auto_approve_products") else "pending_review", "created_at": now()}
    await db.products.insert_one(dict(p))
    return {"id": p["id"], "status": p["status"]}


@router.put("/products/{pid}")
async def update_product(pid: str, body: ProductIn, s: dict = Depends(my_supplier), member: dict = Depends(supplier_only)):
    _verified(s)
    cur = await db.products.find_one({"id": pid, "supplier_id": s["id"]}, {"_id": 0, "images": 1, "shipping_options": 1})
    if not cur:
        raise HTTPException(404, "Not found")
    await _check_images(body.images, member, tuple(cur.get("images") or []))
    settings = await get_settings()
    upd = {**_validate(body), "status": "approved" if settings.get("auto_approve_products") else "pending_review"}
    old = {(o["mode"], o["origin"], o["incoterm"]): o["id"] for o in cur.get("shipping_options", [])}
    for o in upd["shipping_options"]:
        o["id"] = old.get((o["mode"], o["origin"], o["incoterm"]), o["id"])
    r = await db.products.update_one({"id": pid, "supplier_id": s["id"]}, {"$set": upd})
    if not r.matched_count:
        raise HTTPException(404, "Not found")
    return {"ok": True, "status": upd["status"]}


@router.get("/rfqs")
async def open_rfqs(s: dict = Depends(my_supplier)):
    _verified(s)
    pref = ["any", "CN" if s["origin_country"] == "CN" else "EU"]
    rfqs = await db.rfqs.find({"status": "open", "origin_pref": {"$in": pref}}, {"_id": 0, "buyer_id": 0}).sort("created_at", -1).to_list(100)
    mine = {q["rfq_id"]: q async for q in db.quotes.find({"supplier_id": s["id"]}, {"_id": 0})}
    return [{**r, "my_quote": mine.get(r["id"])} for r in rfqs]


class QuoteIn(BaseModel):
    unit_price: float = Field(gt=0)
    currency: str
    moq: int = Field(ge=1)
    lead_time_days: int = Field(ge=0)
    shipping_mode: str
    origin: str
    incoterm: str
    freight_cost: float = Field(ge=0)
    transit_min: int = Field(ge=0)
    transit_max: int = Field(ge=0)
    valid_until: str
    notes: str = ""


@router.post("/rfqs/{rid}/quotes")
async def submit_quote(rid: str, body: QuoteIn, s: dict = Depends(my_supplier), member: dict = Depends(supplier_only)):
    _verified(s)
    if not s.get("order_acceptance"):
        raise HTTPException(403, "Your account is not yet enabled to accept orders")
    r = await db.rfqs.find_one({"id": rid, "status": "open"}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Not found")
    if body.currency not in CURRENCIES or body.incoterm not in INCOTERMS:
        raise HTTPException(400, "Invalid currency or Incoterm")
    if await db.quotes.find_one({"rfq_id": rid, "supplier_id": s["id"], "status": "submitted"}):
        raise HTTPException(409, "You already quoted on this RFQ")
    q = {"id": new_id("qt_"), "rfq_id": rid, "supplier_id": s["id"], "supplier_code": s["code"],
         "supplier_region": s.get("region"), "supplier_user_id": member["user_id"], **body.model_dump(),
         "notes": mask_contacts(body.notes), "status": "submitted", "created_at": now()}
    await db.quotes.insert_one(dict(q))
    from core import notify
    await notify(r["buyer_id"], f"New quotation from {s['code']} on {r['ref']}.", f"/rfqs/{rid}")
    return {"id": q["id"]}


@router.get("/orders")
async def my_orders(s: dict = Depends(my_supplier)):
    return await db.orders.find({"supplier_id": s["id"]}, {"_id": 0, "buyer_id": 0}).sort("created_at", -1).to_list(200)


class FulfilIn(BaseModel):
    status: str
    note: str = ""
    tracking_number: str = ""
    document_file_id: str = ""
    document_type: str = ""


@router.post("/orders/{oid}/fulfilment")
async def update_fulfilment(oid: str, body: FulfilIn, s: dict = Depends(my_supplier), member: dict = Depends(supplier_only)):
    if body.status not in FULFIL:
        raise HTTPException(400, "Invalid status")
    o = await db.orders.find_one({"id": oid, "supplier_id": s["id"]}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Not found")
    if o["payment_status"] not in ("paid", "partially_refunded"):
        raise HTTPException(409, "Fulfilment can start only after verified payment")
    cur = FULFIL.index(o["status"]) if o["status"] in FULFIL else -1
    if FULFIL.index(body.status) < cur:
        raise HTTPException(409, "Status cannot move backwards")
    upd = {"status": body.status}
    if body.tracking_number:
        upd["tracking_number"] = body.tracking_number
    push = {"timeline": {"at": now(), "status": body.status, "note": mask_contacts(body.note), "by": s["code"]}}
    if body.document_file_id:
        f = (await owned_files([body.document_file_id], member, "inspection_report"))[0]
        await db.files.update_one({"id": f["id"]}, {"$set": {"order_id": oid}})
        push["documents"] = {"type": body.document_type or "inspection_report", "file_id": f["id"], "name": f["name"], "at": now()}
    await db.orders.update_one({"id": oid}, {"$set": upd, "$push": push})
    from core import notify
    await notify(o["buyer_id"], f"Order {o['ref']}: {body.status.replace('_', ' ')}.", f"/orders/{oid}")
    return {"ok": True}


@router.get("/settlements")
async def settlements(s: dict = Depends(my_supplier)):
    orders = await db.orders.find({"supplier_id": s["id"], "payment_status": {"$in": ["paid", "partially_refunded"]}},
                                  {"_id": 0, "id": 1, "ref": 1, "status": 1, "ledger": 1, "settled": 1}).to_list(500)
    acct = f"supplier_payable:{s['id']}"
    bal = {}
    async for e in db.ledger.find({"account": acct}, {"_id": 0}):
        bal[e["currency"]] = round(bal.get(e["currency"], 0) + e["credit"] - e["debit"], 2)
    paid = await db.settlements.find({"supplier_id": s["id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)
    return {"orders": orders, "outstanding": bal, "settlements": paid, "payout_eligible": s.get("payout_eligible")}
