import os
import re
import uuid
import logging
from datetime import datetime, timezone, timedelta
from decimal import Decimal, ROUND_HALF_UP

import requests
from fastapi import Depends, HTTPException
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo import ReturnDocument

try:
    from backend.clerk_auth import require_user
except ModuleNotFoundError:
    from clerk_auth import require_user

log = logging.getLogger("r2mile")
client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]

CURRENCIES = ["XAF", "NGN", "GHS", "ZAR", "XOF", "KES", "EUR", "USD", "GBP", "CNY"]
ZERO_DECIMAL = {"XAF", "XOF"}

ROLES = ["admin", "supplier", "buyer"]
DEFAULT_ROLE = "buyer"
RETIRED_ROLES = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id(prefix: str = "") -> str:
    return f"{prefix}{uuid.uuid4().hex[:12]}"


def money(value, currency: str) -> float:
    q = Decimal("1") if currency in ZERO_DECIMAL else Decimal("0.01")
    return float(Decimal(str(value)).quantize(q, rounding=ROUND_HALF_UP))


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


def _clerk_user(user_id: str) -> dict:
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    return r.json()


def _primary_email(cu: dict) -> str:
    emails = cu.get("email_addresses") or []
    pid = cu.get("primary_email_address_id")
    for e in emails:
        if e["id"] == pid:
            return e["email_address"]
    return emails[0]["email_address"] if emails else ""


def _is_admin(cu: dict) -> bool:
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    return any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
               for e in cu.get("email_addresses", []))


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):
        cu = _clerk_user(uid)
        role = "admin" if _is_admin(cu) else DEFAULT_ROLE
        await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
        member = await db.users.find_one_and_update(
            {"user_id": uid},
            {"$setOnInsert": {"user_id": uid, "role": role, "email": _primary_email(cu),
                              "name": f"{cu.get('first_name') or ''} {cu.get('last_name') or ''}".strip(),
                              "created_at": now(), "onboarded": False}},
            upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    return {**member, "env": ENV, "role": effective_role(member["role"])}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed")
        return member
    return check


async def get_settings() -> dict:
    return await db.settings.find_one({"_id": "global"}, {"_id": 0}) or {}


# ---------- FX ----------
FX_URL = "https://open.er-api.com/v6/latest/USD"


async def get_rates(force: bool = False) -> dict:
    doc = await db.fx.find_one({"_id": "rates"}, {"_id": 0})
    stale = not doc or datetime.fromisoformat(doc["fetched_at"]) < datetime.now(timezone.utc) - timedelta(hours=12)
    if force or stale:
        try:
            data = requests.get(FX_URL, timeout=8).json()
            if data.get("result") == "success":
                live = {c: float(data["rates"][c]) for c in CURRENCIES if c in data["rates"]}
                await db.fx.update_one({"_id": "rates"}, {"$set": {"live": live, "fetched_at": now(),
                                       "source": "open.er-api.com"}, "$setOnInsert": {"overrides": {}}}, upsert=True)
                doc = await db.fx.find_one({"_id": "rates"}, {"_id": 0})
        except Exception as exc:
            log.warning("FX refresh failed: %s", exc)
    if not doc:
        raise HTTPException(503, "Exchange rates unavailable")
    rates = {**doc.get("live", {}), **{k: v for k, v in (doc.get("overrides") or {}).items() if v}}
    rates["USD"] = 1.0
    return {"base": "USD", "rates": rates, "fetched_at": doc["fetched_at"], "source": doc.get("source"),
            "overrides": doc.get("overrides") or {}}


def convert(amount: float, frm: str, to: str, rates: dict) -> float:
    if frm == to:
        return float(amount)
    return float(Decimal(str(amount)) / Decimal(str(rates[frm])) * Decimal(str(rates[to])))


# ---------- notifications & ledger ----------
async def notify(user_id: str, text: str, link: str = ""):
    if user_id:
        await db.notifications.insert_one({"id": new_id("n_"), "user_id": user_id, "text": text, "link": link,
                                           "read": False, "created_at": now()})


async def ledger_post(event_key: str, order_id: str, currency: str, lines: list, memo: str):
    """Double-entry post; lines = [(account, debit, credit)]. Idempotent on event_key."""
    lines = [l for l in lines if l[1] or l[2]]
    debit = sum(Decimal(str(l[1])) for l in lines)
    credit = sum(Decimal(str(l[2])) for l in lines)
    if abs(debit - credit) > Decimal("0.01"):
        raise ValueError(f"Unbalanced ledger entry {event_key}")
    if await db.ledger.find_one({"event_key": event_key}):
        return False
    entries = [{"id": new_id("le_"), "event_key": event_key, "line": i, "order_id": order_id, "account": a,
                "debit": float(d), "credit": float(c), "currency": currency, "memo": memo, "created_at": now()}
               for i, (a, d, c) in enumerate(lines)]
    try:
        await db.ledger.insert_many(entries)
    except Exception:
        return False
    return True


EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")
PHONE_RE = re.compile(r"\+?\d[\d\s().-]{7,}\d")
URL_RE = re.compile(r"(https?://\S+|www\.\S+|wa\.me/\S+)", re.I)


def mask_contacts(text: str) -> str:
    text = EMAIL_RE.sub("[contact hidden]", text)
    text = URL_RE.sub("[link hidden]", text)
    return PHONE_RE.sub("[contact hidden]", text)
