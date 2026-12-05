from typing import Literal, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from core import db, now, new_id, money, convert, get_rates, get_settings, ledger_post, notify, require_role, \
    ROLES, RANK, IN_ENV, effective_role, CURRENCIES
from payments import ADAPTERS, provider_configured, mark_verified, check_payment, IMPLEMENTED

router = APIRouter(prefix="/api/admin")
admin = require_role("admin")


# ---------------- settings / markets / providers ----------------
SETTING_KEYS = {"commission_default_pct", "commission_rules", "thresholds", "insurance_pct", "fx_markup_pct",
                "bank_tolerance_pct", "mobile_money_timeout_min", "auto_approve_products", "supplier_origins",
                "payable_currencies", "bank_accounts"}


@router.get("/settings")
async def get_all(a: dict = Depends(admin)):
    return await get_settings()


@router.put("/settings")
async def put_settings(body: dict[str, Any], a: dict = Depends(admin)):
    upd = {k: v for k, v in body.items() if k in SETTING_KEYS}
    pct = upd.get("commission_default_pct")
    if pct is not None and not (0 <= float(pct) <= 50):
        raise HTTPException(400, "Commission must be between 0 and 50%")
    for r in upd.get("commission_rules", []):
        if r.get("scope") not in ("supplier", "category", "country") or not (0 <= float(r.get("rate_pct", -1)) <= 50):
            raise HTTPException(400, "Invalid commission rule")
    await db.settings.update_one({"_id": "global"}, {"$set": upd})
    await db.audit.insert_one({"id": new_id("au_"), "by": a["user_id"], "action": "settings", "changes": upd, "at": now()})
    return await get_settings()


@router.get("/markets")
async def markets(a: dict = Depends(admin)):
    ms = await db.markets.find({}, {"_id": 0}).to_list(100)
    providers = {p["id"]: p async for p in db.providers.find({}, {"_id": 0})}
    for m in ms:
        for x in m["methods"]:
            p = providers.get(x["provider"], {})
            x["provider_ready"] = bool(p.get("enabled") and x["provider"] in IMPLEMENTED and provider_configured(x["provider"]))
    return ms


class MarketIn(BaseModel):
    active: bool | None = None
    buyer_registration: bool | None = None
    shipping_destination: bool | None = None
    languages: list[str] | None = None
    duty_pct: float | None = Field(None, ge=0, le=200)
    vat_pct: float | None = Field(None, ge=0, le=100)
    clearance_fee_usd: float | None = Field(None, ge=0)
    clear_estimates: bool = False
    methods: list[dict] | None = None


@router.put("/markets/{code}")
async def update_market(code: str, body: MarketIn, a: dict = Depends(admin)):
    upd = {k: v for k, v in body.model_dump().items() if v is not None and k != "clear_estimates"}
    if body.clear_estimates:
        upd.update({"duty_pct": None, "vat_pct": None, "clearance_fee_usd": None})
    if "methods" in upd:
        upd["methods"] = [{k: v for k, v in m.items() if k != "provider_ready"} for m in upd["methods"]]
    r = await db.markets.update_one({"code": code}, {"$set": upd})
    if not r.matched_count:
        raise HTTPException(404, "Not found")
    await db.audit.insert_one({"id": new_id("au_"), "by": a["user_id"], "action": f"market:{code}", "changes": upd, "at": now()})
    return {"ok": True}


@router.get("/providers")
async def providers(a: dict = Depends(admin)):
    out = await db.providers.find({}, {"_id": 0}).to_list(20)
    return [{**p, "configured": provider_configured(p["id"]), "implemented": p["id"] in IMPLEMENTED} for p in out]


class ToggleIn(BaseModel):
    enabled: bool


@router.put("/providers/{pid}")
async def toggle_provider(pid: str, body: ToggleIn, a: dict = Depends(admin)):
    await db.providers.update_one({"id": pid}, {"$set": {"enabled": body.enabled}})
    return {"ok": True}


# ---------------- verification / moderation ----------------
@router.get("/suppliers")
async def suppliers(a: dict = Depends(admin)):
    return await db.suppliers.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)


class SupplierStatusIn(BaseModel):
    marketplace_verification: Literal["not_submitted", "pending", "verified", "rejected", "suspended"] | None = None
    payment_verification: Literal["not_started", "pending", "verified", "rejected"] | None = None
    order_acceptance: bool | None = None
    payout_eligible: bool | None = None
    commission_pct: float | None = Field(None, ge=0, le=50)
    clear_commission: bool = False
    note: str = ""


@router.put("/suppliers/{sid}")
async def supplier_status(sid: str, body: SupplierStatusIn, a: dict = Depends(admin)):
    s = await db.suppliers.find_one({"id": sid}, {"_id": 0})
    if not s:
        raise HTTPException(404, "Not found")
    upd = {k: v for k, v in body.model_dump().items() if v is not None and k not in ("clear_commission", "note")}
    if body.clear_commission:
        upd["commission_pct"] = None
    merged = {**s, **upd}
    if merged.get("order_acceptance") and merged["marketplace_verification"] != "verified":
        raise HTTPException(400, "Only verified suppliers can accept orders")
    if merged.get("payout_eligible") and (merged["payment_verification"] != "verified" or not merged.get("payout_account")):
        raise HTTPException(400, "Payout needs a verified payment-provider onboarding and a beneficiary account")
    if merged["marketplace_verification"] != "verified":
        upd["order_acceptance"] = False
    await db.suppliers.update_one({"id": sid}, {"$set": upd})
    await db.audit.insert_one({"id": new_id("au_"), "by": a["user_id"], "action": f"supplier:{sid}", "changes": upd,
                               "note": body.note, "at": now()})
    if s.get("user_id"):
        await notify(s["user_id"], "Your supplier account status was updated.", "/supplier")
    return {"ok": True}


@router.get("/products")
async def products(status: str = "", a: dict = Depends(admin)):
    q = {"status": status} if status else {}
    return await db.products.find(q, {"_id": 0}).sort("created_at", -1).to_list(500)


class ProductStatusIn(BaseModel):
    status: Literal["approved", "rejected", "pending_review", "suspended"]
    note: str = ""
    verification_level: Literal["supplier_declared", "document_verified", "r2mile_inspected", "third_party_inspected",
                                "authenticity_verified"] | None = None


@router.put("/products/{pid}")
async def product_status(pid: str, body: ProductStatusIn, a: dict = Depends(admin)):
    upd = {"status": body.status, "moderation_note": body.note}
    if body.verification_level:
        upd["verification_level"] = body.verification_level
    r = await db.products.update_one({"id": pid}, {"$set": upd})
    if not r.matched_count:
        raise HTTPException(404, "Not found")
    await db.audit.insert_one({"id": new_id("au_"), "by": a["user_id"], "action": f"product:{pid}", "changes": upd, "at": now()})
    return {"ok": True}


@router.get("/users")
async def users(a: dict = Depends(admin)):
    people = await db.users.find(IN_ENV, {"_id": 0}).to_list(1000)
    return {"roles": [r for r in ROLES if RANK[r] <= RANK[a["role"]]],
            "users": [{**p, "role": effective_role(p.get("role"))} for p in people]}


class RoleIn(BaseModel):
    role: str


@router.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, a: dict = Depends(admin)):
    if body.role not in ROLES or RANK[body.role] > RANK[a["role"]]:
        raise HTTPException(403, "Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(404, "Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(409, "Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return {"user_id": user_id, "role": body.role}


class BizIn(BaseModel):
    status: Literal["verified", "rejected", "pending"]


@router.put("/users/{user_id}/business-verification")
async def biz_verify(user_id: str, body: BizIn, a: dict = Depends(admin)):
    await db.users.update_one({"user_id": user_id, **IN_ENV}, {"$set": {"business_verification": body.status}})
    await notify(user_id, f"Your business verification is {body.status}.", "/dashboard")
    return {"ok": True}


# ---------------- orders / payments ----------------
@router.get("/orders")
async def orders(a: dict = Depends(admin)):
    return await db.orders.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)


class AdminOrderStatusIn(BaseModel):
    status: str
    note: str = ""


@router.put("/orders/{oid}/status")
async def order_status(oid: str, body: AdminOrderStatusIn, a: dict = Depends(admin)):
    o = await db.orders.find_one({"id": oid}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Not found")
    allowed = ["in_production", "ready_to_ship", "shipped", "in_transit", "customs_clearance", "delivered", "completed"]
    if body.status == "cancelled":
        if o["payment_status"] != "unpaid":
            raise HTTPException(409, "Paid orders are closed through refunds")
    elif body.status not in allowed or o["payment_status"] not in ("paid", "partially_refunded"):
        raise HTTPException(409, "Fulfilment statuses need a verified payment")
    await db.orders.update_one({"id": oid}, {"$set": {"status": body.status},
                               "$push": {"timeline": {"at": now(), "status": body.status, "note": body.note, "by": "R2MiLe"}}})
    return {"ok": True}


@router.get("/payments")
async def payments(a: dict = Depends(admin)):
    return await db.payments.find({}, {"_id": 0, "phone": 0}).sort("created_at", -1).to_list(500)


@router.post("/payments/{pid}/recheck")
async def recheck(pid: str, a: dict = Depends(admin)):
    p = await db.payments.find_one({"id": pid}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    return await check_payment(p)


# ---------------- bank reconciliation ----------------
class ReceiptIn(BaseModel):
    bank_txn_id: str = Field(min_length=3)
    amount: float = Field(gt=0)
    currency: str
    reference_text: str = ""
    payer_name: str = ""
    value_date: str
    bank_fee: float = 0


async def _apply_receipt(rc: dict, p: dict):
    if p["status"] in ("verified", "duplicate", "refunded"):
        await db.bank_receipts.update_one({"id": rc["id"]}, {"$set": {"status": "duplicate_payment", "payment_id": p["id"]}})
        return "duplicate_payment"
    if rc["currency"] != p["currency"]:
        await db.bank_receipts.update_one({"id": rc["id"]}, {"$set": {"status": "unmatched", "issue": "currency_mismatch",
                                          "payment_id": p["id"]}})
        return "currency_mismatch"
    total = money(p.get("received_total", 0) + rc["amount"], p["currency"])
    await db.payments.update_one({"id": p["id"]}, {"$set": {"received_total": total},
                                 "$push": {"events": {"at": now(), "event": f"bank_receipt {rc['bank_txn_id']} {rc['amount']}"}}})
    await db.bank_receipts.update_one({"id": rc["id"]}, {"$set": {"status": "matched", "payment_id": p["id"]}})
    await mark_verified({**p, "received_total": total}, total, p["currency"])
    return (await db.payments.find_one({"id": p["id"]}, {"_id": 0, "status": 1}))["status"]


@router.post("/bank-receipts")
async def add_receipt(body: ReceiptIn, a: dict = Depends(admin)):
    if body.currency not in CURRENCIES:
        raise HTTPException(400, "Unsupported currency")
    if await db.bank_receipts.find_one({"bank_txn_id": body.bank_txn_id}):
        raise HTTPException(409, "This bank transaction was already recorded")
    rc = {"id": new_id("rc_"), **body.model_dump(), "status": "unmatched", "recorded_by": a["user_id"], "created_at": now()}
    await db.bank_receipts.insert_one(dict(rc))
    ref = body.reference_text.upper().replace(" ", "")
    p = None
    if ref:
        async for cand in db.payments.find({"method_type": "bank_transfer", "reference": {"$ne": None}}, {"_id": 0}):
            if cand["reference"] in ref:
                p = cand
                break
    result = await _apply_receipt(rc, p) if p else "unmatched"
    return {"id": rc["id"], "result": result}


@router.get("/bank-receipts")
async def receipts(a: dict = Depends(admin)):
    return await db.bank_receipts.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)


class MatchIn(BaseModel):
    payment_id: str


@router.post("/bank-receipts/{rid}/match")
async def match(rid: str, body: MatchIn, a: dict = Depends(admin)):
    rc = await db.bank_receipts.find_one({"id": rid, "status": "unmatched"}, {"_id": 0})
    p = await db.payments.find_one({"id": body.payment_id, "method_type": "bank_transfer"}, {"_id": 0})
    if not rc or not p:
        raise HTTPException(404, "Not found")
    return {"result": await _apply_receipt(rc, p)}


# ---------------- refunds / settlements / adjustments ----------------
class RefundIn(BaseModel):
    amount: float = Field(gt=0)
    reason: str = Field(min_length=3)
    payment_id: str | None = None


async def _post_refund(rf: dict):
    o = await db.orders.find_one({"id": rf["order_id"]}, {"_id": 0})
    L = o["ledger"]
    cur = L["currency"]
    s = rf["amount"] / L["received"]
    comm = money(L["commission"] * s, cur)
    fee = money(L["fee"] * s, cur)
    credit = money(max(0, L["received"] - L["supplier_entitlement"] - L["commission"] - L["fee"]) * s, cur)
    sup = money(rf["amount"] - comm - fee - credit, cur)
    lines = [(f"supplier_payable:{o['supplier_id']}", sup, 0), ("commission_revenue", comm, 0), ("payment_fees", fee, 0)]
    if credit:
        lines.append((f"buyer_credit:{o['buyer_id']}", credit, 0))
    lines.append((f"clearing:{rf['provider']}", 0, rf["amount"]))
    await ledger_post(f"refund:{rf['id']}", o["id"], cur, lines, f"Refund {rf['id']} incl. commission reversal {comm}")
    total = money(o.get("refunded_total", 0) + rf["amount"], cur)
    full = total >= L["received"] - 0.01
    await db.orders.update_one({"id": o["id"]}, {"$set": {"refunded_total": total,
                               "payment_status": "refunded" if full else "partially_refunded",
                               **({"status": "refunded"} if full else {})},
                               "$push": {"timeline": {"at": now(), "status": "refund", "note": f"Refund of {rf['amount']} {cur} completed"}}})
    await notify(o["buyer_id"], f"Refund of {rf['amount']} {cur} completed for {o['ref']}.", f"/orders/{o['id']}")


@router.post("/orders/{oid}/refunds")
async def create_refund(oid: str, body: RefundIn, a: dict = Depends(admin)):
    o = await db.orders.find_one({"id": oid}, {"_id": 0})
    if not o or o["payment_status"] not in ("paid", "partially_refunded"):
        raise HTTPException(409, "Only paid orders can be refunded")
    if o.get("settled"):
        raise HTTPException(409, "Supplier already settled; record a recovery adjustment instead")
    p = await db.payments.find_one({"id": body.payment_id or o["paid_payment_id"]}, {"_id": 0})
    pending = sum([r["amount"] async for r in db.refunds.find({"order_id": oid, "status": {"$in": ["pending", "pending_manual"]}})])
    refundable = money(o["ledger"]["received"] - o.get("refunded_total", 0) - pending, p["currency"])
    if body.amount > refundable:
        raise HTTPException(400, f"Maximum refundable is {refundable} {p['currency']}")
    rf = {"id": new_id("rf_"), "order_id": oid, "order_ref": o["ref"], "payment_id": p["id"], "provider": p["provider"],
          "amount": money(body.amount, p["currency"]), "currency": p["currency"], "reason": body.reason, "created_at": now()}
    try:
        res = await ADAPTERS[p["provider"]].refund(p, rf["amount"])
    except Exception as exc:
        raise HTTPException(502, f"Refund failed at provider: {exc}")
    rf.update({"status": res["status"], "provider_ref": res.get("provider_ref")})
    await db.refunds.insert_one(dict(rf))
    if rf["status"] == "completed":
        await _post_refund(rf)
    return {k: v for k, v in rf.items() if k != "_id"}


class CompleteRefundIn(BaseModel):
    bank_reference: str = Field(min_length=3)


@router.post("/refunds/{rid}/complete")
async def complete_refund(rid: str, body: CompleteRefundIn, a: dict = Depends(admin)):
    rf = await db.refunds.find_one({"id": rid, "status": {"$in": ["pending", "pending_manual"]}}, {"_id": 0})
    if not rf:
        raise HTTPException(404, "Not found")
    r = await db.refunds.update_one({"id": rid, "status": rf["status"]},
                                    {"$set": {"status": "completed", "provider_ref": body.bank_reference, "completed_at": now()}})
    if r.modified_count:
        await _post_refund(rf)
    return {"ok": True}


@router.get("/refunds")
async def refunds(a: dict = Depends(admin)):
    return await db.refunds.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)


class SettlementIn(BaseModel):
    partner_reference: str = Field(min_length=3)
    partner: str = Field(min_length=2)


@router.post("/orders/{oid}/settlement")
async def settle(oid: str, body: SettlementIn, a: dict = Depends(admin)):
    o = await db.orders.find_one({"id": oid}, {"_id": 0})
    if not o or o["status"] not in ("delivered", "completed") or o.get("settled"):
        raise HTTPException(409, "Order must be delivered and not yet settled")
    if await db.disputes.find_one({"order_id": oid, "status": {"$in": ["open", "investigating"]}}):
        raise HTTPException(409, "Resolve open disputes first")
    sup = await db.suppliers.find_one({"id": o["supplier_id"]}, {"_id": 0})
    if not sup.get("payout_eligible"):
        raise HTTPException(409, "Supplier is not payout-eligible")
    cur = o["ledger"]["currency"]
    acct = f"supplier_payable:{sup['id']}"
    bal = sum([e["credit"] - e["debit"] async for e in db.ledger.find({"order_id": oid, "account": acct})])
    amount = money(bal, cur)
    if amount <= 0:
        raise HTTPException(409, "Nothing to settle")
    st = {"id": new_id("st_"), "order_id": oid, "order_ref": o["ref"], "supplier_id": sup["id"], "amount": amount,
          "currency": cur, "payout_currency": sup["payout_account"]["currency"], "partner": body.partner,
          "partner_reference": body.partner_reference, "status": "executed", "created_at": now()}
    if await ledger_post(f"settle:{oid}", oid, cur, [(acct, amount, 0), ("clearing:payout_partner", 0, amount)],
                         f"Supplier settlement via {body.partner} {body.partner_reference}"):
        await db.settlements.insert_one(dict(st))
        await db.orders.update_one({"id": oid}, {"$set": {"settled": True}})
        if sup.get("user_id"):
            await notify(sup["user_id"], f"Settlement recorded for {o['ref']}: {amount} {cur}.", "/supplier")
    return {k: v for k, v in st.items() if k != "_id"}


class AdjIn(BaseModel):
    kind: Literal["chargeback", "adjustment"]
    amount: float = Field(gt=0)
    memo: str = Field(min_length=3)
    debit_account: str = "chargeback_losses"


@router.post("/orders/{oid}/adjustments")
async def adjust(oid: str, body: AdjIn, a: dict = Depends(admin)):
    o = await db.orders.find_one({"id": oid}, {"_id": 0})
    if not o or not o.get("ledger"):
        raise HTTPException(409, "Order has no posted payment")
    cur = o["ledger"]["currency"]
    p = await db.payments.find_one({"id": o["paid_payment_id"]}, {"_id": 0, "provider": 1})
    key = new_id(f"{body.kind}:")
    debit = "chargeback_losses" if body.kind == "chargeback" else body.debit_account
    await ledger_post(key, oid, cur, [(debit, body.amount, 0), (f"clearing:{p['provider']}", 0, body.amount)], body.memo)
    if body.kind == "chargeback":
        await db.orders.update_one({"id": oid}, {"$push": {"timeline": {"at": now(), "status": "chargeback", "note": body.memo}}})
    return {"ok": True}


@router.get("/ledger")
async def ledger(order_id: str = "", a: dict = Depends(admin)):
    q = {"order_id": order_id} if order_id else {}
    return await db.ledger.find(q, {"_id": 0}).sort([("created_at", -1), ("line", 1)]).to_list(1000)


# ---------------- disputes ----------------
@router.get("/disputes")
async def disputes(a: dict = Depends(admin)):
    return await db.disputes.find({}, {"_id": 0}).sort("created_at", -1).to_list(500)


class DisputeUpd(BaseModel):
    status: Literal["open", "investigating", "resolved_buyer", "resolved_supplier", "closed"]
    resolution: str = ""


@router.put("/disputes/{did}")
async def update_dispute(did: str, body: DisputeUpd, a: dict = Depends(admin)):
    d = await db.disputes.find_one({"id": did}, {"_id": 0})
    if not d:
        raise HTTPException(404, "Not found")
    await db.disputes.update_one({"id": did}, {"$set": {"status": body.status, "resolution": body.resolution, "updated_at": now()}})
    await notify(d["buyer_id"], f"Dispute on {d['order_ref']}: {body.status.replace('_', ' ')}.", f"/orders/{d['order_id']}")
    return {"ok": True}


# ---------------- FX ----------------
@router.post("/fx/refresh")
async def fx_refresh(a: dict = Depends(admin)):
    return await get_rates(force=True)


class FxOverride(BaseModel):
    overrides: dict[str, float | None]


@router.put("/fx/overrides")
async def fx_override(body: FxOverride, a: dict = Depends(admin)):
    clean = {k: v for k, v in body.overrides.items() if k in CURRENCIES and k != "USD" and (v is None or v > 0)}
    await db.fx.update_one({"_id": "rates"}, {"$set": {"overrides": clean}})
    return await get_rates()


# ---------------- analytics ----------------
@router.get("/analytics")
async def analytics(a: dict = Depends(admin)):
    rates = (await get_rates())["rates"]
    usd = lambda v, c: convert(v, c, "USD", rates)
    acc = {"gtv": 0, "commission": 0, "fees": 0, "entitlements": 0, "payouts": 0, "refunds": 0, "chargebacks": 0}
    exposure, by_country, by_region = {}, {}, {}
    sup_region = {s["id"]: ("China" if s["origin_country"] == "CN" else "Europe")
                  async for s in db.suppliers.find({}, {"_id": 0, "id": 1, "origin_country": 1})}
    orders = {o["id"]: o async for o in db.orders.find({}, {"_id": 0, "id": 1, "destination": 1, "supplier_id": 1})}
    async for e in db.ledger.find({}, {"_id": 0}):
        v = usd(e["credit"] - e["debit"], e["currency"])
        acct, key = e["account"], e["event_key"].split(":")[0]
        if acct.startswith("clearing:") and key == "pay":
            acc["gtv"] -= v
        if acct == "commission_revenue":
            acc["commission"] += v
            o = orders.get(e["order_id"], {})
            c = (o.get("destination") or {}).get("country", "?")
            by_country[c] = by_country.get(c, 0) + v
            reg = sup_region.get(o.get("supplier_id"), "?")
            by_region[reg] = by_region.get(reg, 0) + v
        if acct == "payment_fees":
            acc["fees"] += v
        if acct.startswith("supplier_payable:") and key == "pay":
            acc["entitlements"] += v
        if acct.startswith("supplier_payable:") and key == "settle":
            acc["payouts"] -= v
        if acct.startswith("clearing:") and key == "refund":
            acc["refunds"] -= v
        if acct == "chargeback_losses":
            acc["chargebacks"] -= v
        if acct.startswith("clearing:"):
            exposure[e["currency"]] = exposure.get(e["currency"], 0) - (e["credit"] - e["debit"])
    counts = {
        "orders": await db.orders.count_documents({}),
        "paid_orders": await db.orders.count_documents({"payment_status": {"$in": ["paid", "partially_refunded", "refunded"]}}),
        "awaiting_payment": await db.payments.count_documents({"status": {"$in": ["pending", "awaiting_transfer", "underpaid"]}}),
        "unmatched_receipts": await db.bank_receipts.count_documents({"status": "unmatched"}),
        "pending_suppliers": await db.suppliers.count_documents({"marketplace_verification": "pending"}),
        "pending_products": await db.products.count_documents({"status": "pending_review"}),
        "open_disputes": await db.disputes.count_documents({"status": {"$in": ["open", "investigating"]}}),
    }
    r2 = lambda d: {k: round(v, 2) for k, v in d.items()}
    return {"usd": r2(acc), "currency_exposure": r2(exposure), "commission_by_country_usd": r2(by_country),
            "commission_by_region_usd": r2(by_region), "counts": counts}
