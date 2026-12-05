import re
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field

from core import db, now, new_id, money, convert, get_rates, get_settings, notify, current_member, require_role, \
    mask_contacts, CURRENCIES
from pricing import unit_price, commission_rate, breakdown, freight_cost, find_option, INCOTERMS
from pdfs import order_pdf, bank_pdf

router = APIRouter(prefix="/api")
PUBLIC_SUP = {"_id": 0, "id": 1, "code": 1, "origin_country": 1, "region": 1, "type": 1, "years": 1,
              "certifications": 1, "audit_year": 1, "marketplace_verification": 1, "is_sample": 1}
FULFIL = ["in_production", "ready_to_ship", "shipped", "in_transit", "customs_clearance", "delivered"]
EU = ["DE", "FR", "IT", "ES", "NL", "PL", "PT", "BE", "AT", "SE", "FI"]


def _public_supplier(s):
    return {k: s.get(k) for k in PUBLIC_SUP if k != "_id"}


async def _suppliers_map(ids):
    return {s["id"]: _public_supplier(s) async for s in db.suppliers.find({"id": {"$in": list(ids)}}, PUBLIC_SUP)}


# ---------------- public ----------------
@router.get("/public/config")
async def public_config():
    markets = await db.markets.find({"active": True}, {"_id": 0, "methods": 0}).to_list(50)
    cats = [c["name"] async for c in db.categories.find({}, {"_id": 0})]
    settings = await get_settings()
    return {"markets": markets, "currencies": CURRENCIES, "categories": cats, "incoterms": INCOTERMS,
            "commission_default_pct": settings.get("commission_default_pct"), "supplier_origins": settings.get("supplier_origins", []),
            "supplier_types": SUPPLIER_TYPES}


@router.get("/public/payment-methods")
async def public_methods():
    out = []
    async for m in db.markets.find({"active": True}, {"_id": 0, "code": 1, "name": 1, "methods": 1}):
        out.append({"code": m["code"], "name": m["name"],
                    "methods": [x["label"] for x in m["methods"] if x.get("enabled") and x["provider"] in ("stripe", "flutterwave", "bank_transfer")]})
    return out


@router.get("/fx")
async def fx():
    return await get_rates()


@router.get("/products")
async def list_products(q: str = "", category: str = "", origin: str = "", condition: str = "", grade: str = "",
                        verified: str = "", limit: int = Query(48, le=100)):
    query = {"status": "approved"}
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"title": rx}, {"brand": rx}, {"model": rx}, {"category": rx}]
    if condition:
        query["condition"] = condition
    if grade:
        query["grade"] = grade
    if verified == "1":
        query["verification_level"] = {"$ne": "supplier_declared"}
    if category:
        query["category"] = category
    if origin in ("CN", "EU"):
        codes = ["CN"] if origin == "CN" else EU
        query["supplier_id"] = {"$in": [s["id"] async for s in db.suppliers.find({"origin_country": {"$in": codes}}, {"id": 1})]}
    items = await db.products.find(query, {"_id": 0}).sort("created_at", -1).to_list(limit)
    sups = await _suppliers_map({p["supplier_id"] for p in items})
    return [{**p, "supplier": sups.get(p["supplier_id"])} for p in items]


@router.get("/products/{pid}")
async def get_product(pid: str):
    p = await db.products.find_one({"id": pid, "status": "approved"}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    sups = await _suppliers_map([p["supplier_id"]])
    return {**p, "supplier": sups.get(p["supplier_id"])}


@router.get("/suppliers/featured")
async def featured_suppliers():
    items = await db.suppliers.find({"marketplace_verification": "verified"}, PUBLIC_SUP).to_list(12)
    return items


class LandedIn(BaseModel):
    product_id: str
    qty: int = Field(ge=1)
    country: str
    shipping_option_id: str
    currency: str


async def _quote(product, qty, country, option_id):
    market = await db.markets.find_one({"code": country, "active": True}, {"_id": 0})
    if not market:
        raise HTTPException(400, "Destination not supported")
    supplier = await db.suppliers.find_one({"id": product["supplier_id"]}, {"_id": 0})
    opt = find_option(product, option_id, country)
    settings = await get_settings()
    rates = (await get_rates())["rates"]
    up = unit_price(product, qty)
    rate, src = commission_rate(settings, supplier, product["category"], country)
    b = breakdown(currency=product["currency"], product_value=up * qty, freight=freight_cost(product, opt, qty),
                  settings=settings, market=market, rates=rates, rate_pct=rate, rate_source=src, incoterm=opt["incoterm"])
    return b, up, opt, supplier, market


@router.post("/landed-cost")
async def landed_cost(body: LandedIn):
    p = await db.products.find_one({"id": body.product_id, "status": "approved"}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    b, up, opt, _, _ = await _quote(p, body.qty, body.country, body.shipping_option_id)
    fx = await get_rates()
    conv = {k: (None if v is None else money(convert(v, p["currency"], body.currency, fx["rates"]), body.currency))
            for k, v in b.items() if k in ("product_value", "freight", "insurance", "duties_est", "taxes_est",
                                           "clearance_est", "commission", "amount_due", "landed_total_est")}
    return {"original": b, "unit_price": up, "converted": {**conv, "currency": body.currency},
            "rate": convert(1, p["currency"], body.currency, fx["rates"]), "rate_timestamp": fx["fetched_at"],
            "transit": [opt["transit_min"], opt["transit_max"]], "mode": opt["mode"], "origin": opt["origin"],
            "weight_kg": round(p["unit_weight_kg"] * body.qty, 2), "volume_cbm": round(p["unit_volume_cbm"] * body.qty, 3)}


# ---------------- me / onboarding ----------------
SUPPLIER_TYPES = ["Manufacturer / Producer", "Factory", "Wholesaler", "Distributor", "Trading company", "Exporter",
                  "Brand owner", "Authorized retailer", "Dropshipping supplier", "Vehicle dealer", "Used-product specialist"]


class OnboardIn(BaseModel):
    account_type: Literal["buyer", "supplier"]
    buyer_kind: Literal["individual", "business"] = "individual"
    full_name: str = Field(default="", max_length=120)
    company: str = Field(default="", max_length=160)
    trade_name: str = Field(default="", max_length=160)
    country: str
    phone: str = Field(default="", max_length=24)
    whatsapp: str = Field(default="", max_length=24)
    contact_email: str = Field(default="", max_length=160)
    contact_position: str = Field(default="", max_length=80)
    website: str = Field(default="", max_length=200)
    state: str = Field(default="", max_length=120)
    city: str = Field(default="", max_length=120)
    address: str = Field(default="", max_length=300)
    postal_code: str = Field(default="", max_length=20)
    year_established: int | None = Field(default=None, ge=1800, le=2100)
    employees: str = Field(default="", max_length=20)
    main_categories: list[str] = Field(default=[], max_length=12)
    description: str = Field(default="", max_length=2000)
    business_type: str = ""
    registration_number: str = ""
    tax_id: str = ""
    supplier_type: str = "Manufacturer / Producer"
    region: str = ""
    language: str = "en"
    accept_terms: bool = False


@router.get("/me")
async def me(member: dict = Depends(current_member)):
    sup = await db.suppliers.find_one({"user_id": member["user_id"]}, {"_id": 0}) if member["role"] == "supplier" else None
    unread = await db.notifications.count_documents({"user_id": member["user_id"], "read": False})
    return {**member, "supplier": sup, "unread": unread}


@router.post("/onboarding")
async def onboarding(body: OnboardIn, member: dict = Depends(current_member)):
    if member.get("onboarded"):
        raise HTTPException(409, "Already onboarded")
    if not body.accept_terms:
        raise HTTPException(400, "Please accept the Terms & Conditions and Privacy Policy")
    settings = await get_settings()
    if body.account_type == "buyer":
        m = await db.markets.find_one({"code": body.country, "active": True, "buyer_registration": True}, {"_id": 0})
        if not m:
            raise HTTPException(400, "Buyer registration is not open for this country")
        if len(body.full_name.strip()) < 2 and len(body.company.strip()) >= 2:
            body.full_name, body.buyer_kind = body.company, "business"
        if len(body.full_name.strip()) < 2:
            raise HTTPException(400, "Enter your full name")
        if body.buyer_kind == "business" and len(body.company.strip()) < 2:
            raise HTTPException(400, "Enter your business name")
        phone = ""
        if body.phone.strip():
            digits = re.sub(r"\D", "", body.phone)
            dial = m["dial"].lstrip("+")
            local = digits[len(dial):] if digits.startswith(dial) and len(digits) > m["phone_digits"] else digits
            if len(local) > m["phone_digits"] and m["code"] != "CI":
                local = local.lstrip("0")
            if len(local) != m["phone_digits"]:
                raise HTTPException(400, f"Phone must have {m['phone_digits']} digits after {m['dial']}")
            phone = f"+{dial}{local}"
        currency = m["currency"]
        company = body.company.strip() if body.buyer_kind == "business" else body.full_name.strip()
    else:
        from geo import valid_location
        if body.country not in settings.get("supplier_origins", []):
            raise HTTPException(400, "Supplier origin country not supported yet")
        need = {"company": body.company, "full_name": body.full_name, "phone": body.phone, "contact_email": body.contact_email,
                "address": body.address, "city": body.city, "state": body.state}
        missing = [k for k, v in need.items() if len(v.strip()) < 2]
        if missing or not body.main_categories:
            raise HTTPException(400, f"Please complete: {', '.join(missing + ([] if body.main_categories else ['main_categories']))}")
        if body.supplier_type not in SUPPLIER_TYPES:
            raise HTTPException(400, "Choose a supplier category")
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", body.contact_email.strip()):
            raise HTTPException(400, "Enter a valid contact email")
        if len(re.sub(r"\D", "", body.phone)) < 7:
            raise HTTPException(400, "Enter a valid phone number with country code")
        if not valid_location(body.country, body.state, body.city):
            raise HTTPException(400, "Choose a valid state/province and city")
        phone, currency, company = body.phone.strip(), "USD", body.company.strip()
    upd = {"onboarded": True, "account_type": body.account_type, "company": company, "country": body.country,
           "full_name": body.full_name.strip(), "buyer_kind": body.buyer_kind if body.account_type == "buyer" else "business",
           "phone": phone, "business_type": body.business_type, "registration_number": body.registration_number,
           "tax_id": body.tax_id, "currency": currency, "language": body.language, "business_verification": "not_submitted",
           "terms_accepted_at": now(),
           "public_code": f"{'BUY' if body.account_type == 'buyer' else 'SUP'}-{body.country}-{secrets.randbelow(9000) + 1000}"}
    if body.account_type == "supplier" and member["role"] == "buyer":
        upd["role"] = "supplier"
        prefix = "CN" if body.country == "CN" else "EU"
        await db.suppliers.insert_one({
            "id": new_id("sup_"), "code": f"R2M-{prefix}-{secrets.randbelow(9000) + 1000}", "user_id": member["user_id"],
            "origin_country": body.country, "region": f"{body.city}, {body.state}", "type": body.supplier_type, "legal_name": company,
            "trade_name": body.trade_name, "contact_name": body.full_name.strip(), "contact_position": body.contact_position,
            "contact_email": body.contact_email.strip(), "contact_phone": phone, "whatsapp": body.whatsapp, "website": body.website,
            "address": {"line": body.address, "city": body.city, "state": body.state, "postal_code": body.postal_code, "country": body.country},
            "registration_number": body.registration_number, "tax_id": body.tax_id, "year_established": body.year_established,
            "employees": body.employees, "main_categories": body.main_categories, "description": body.description,
            "years": (int(now()[:4]) - body.year_established) if body.year_established else None, "certifications": [],
            "audit_year": None, "is_sample": False, "marketplace_verification": "not_submitted",
            "payment_verification": "not_started", "order_acceptance": False, "payout_eligible": False,
            "payout_account": None, "documents": [], "created_at": now()})
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": upd})
    return {"ok": True}


class ContactIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=7, max_length=24)
    email: str = Field(min_length=5, max_length=160)
    company: str = Field(default="", max_length=160)
    state: str = Field(min_length=1, max_length=120)
    city: str = Field(min_length=1, max_length=120)
    address: str = Field(min_length=4, max_length=300)
    postal_code: str = Field(default="", max_length=20)
    notes: str = Field(default="", max_length=500)


@router.put("/orders/{order_id}/contact")
async def set_order_contact(order_id: str, body: ContactIn, member: dict = Depends(current_member)):
    from geo import valid_location
    o = await db.orders.find_one({"id": order_id, "buyer_id": member["user_id"]}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Not found")
    if o["payment_status"] not in ("unpaid", "failed"):
        raise HTTPException(409, "Contact details can't be changed after payment")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", body.email.strip()):
        raise HTTPException(400, "Enter a valid email")
    if len(re.sub(r"\D", "", body.phone)) < 7:
        raise HTTPException(400, "Enter a valid phone number")
    if not valid_location(o["destination"]["country"], body.state, body.city):
        raise HTTPException(400, "Choose a valid region and city")
    contact = {k: v.strip() for k, v in body.model_dump().items()}
    await db.orders.update_one({"id": order_id}, {"$set": {"contact": contact, "destination.address": body.address.strip(),
                                                         "destination.city": contact["city"], "destination.state": contact["state"]}})
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {"last_contact": contact}})
    return {"ok": True}


class ProfileIn(BaseModel):
    company: str | None = None
    language: str | None = None
    currency: str | None = None
    business_type: str | None = None


@router.put("/me/profile")
async def update_profile(body: ProfileIn, member: dict = Depends(current_member)):
    upd = {k: v for k, v in body.model_dump().items() if v is not None}
    if "currency" in upd and upd["currency"] not in CURRENCIES:
        raise HTTPException(400, "Unsupported currency")
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": upd})
    return {"ok": True}


class VerifyDocsIn(BaseModel):
    registration_number: str = Field(min_length=2)
    tax_id: str = ""
    documents: list[str] = []
    note: str = ""


@router.post("/me/business-verification")
async def submit_business_verification(body: VerifyDocsIn, member: dict = Depends(current_member)):
    from files import owned_files
    docs = await owned_files(body.documents, member, "business_doc")
    if not docs:
        raise HTTPException(400, "Upload at least one registration document")
    await db.users.update_one({"user_id": member["user_id"]}, {"$set": {
        "business_verification": "pending", "registration_number": body.registration_number, "tax_id": body.tax_id,
        "verification_docs": docs, "verification_note": body.note, "verification_submitted_at": now()}})
    return {"ok": True}


@router.get("/notifications")
async def notifications(member: dict = Depends(current_member)):
    return await db.notifications.find({"user_id": member["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(30)


@router.post("/notifications/read")
async def read_notifications(member: dict = Depends(current_member)):
    await db.notifications.update_many({"user_id": member["user_id"]}, {"$set": {"read": True}})
    return {"ok": True}


# ---------------- saved quotes ----------------
class SaveQuoteIn(LandedIn):
    pass


@router.post("/saved-quotes")
async def save_quote(body: SaveQuoteIn, member: dict = Depends(current_member)):
    res = await landed_cost(body)
    p = await db.products.find_one({"id": body.product_id}, {"_id": 0, "title": 1, "images": 1})
    doc = {"id": new_id("sq_"), "user_id": member["user_id"], **body.model_dump(), "title": p["title"],
           "image": p["images"][0] if p.get("images") else None, "result": res, "created_at": now()}
    await db.saved_quotes.insert_one(dict(doc))
    return {"id": doc["id"]}


@router.get("/saved-quotes")
async def list_saved(member: dict = Depends(current_member)):
    return await db.saved_quotes.find({"user_id": member["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(50)


@router.delete("/saved-quotes/{qid}")
async def delete_saved(qid: str, member: dict = Depends(current_member)):
    await db.saved_quotes.delete_one({"id": qid, "user_id": member["user_id"]})
    return {"ok": True}


# ---------------- orders ----------------
class OrderIn(BaseModel):
    product_id: str
    qty: int = Field(ge=1)
    shipping_option_id: str
    country: str
    port: str = ""
    address: str = ""


def _ref():
    return f"R2M-{now()[:4]}-{secrets.token_hex(3).upper()}"


async def _require_buyer(member):
    if not member.get("onboarded") or member.get("account_type") != "buyer":
        raise HTTPException(403, "Complete buyer registration first")


async def _create_order(member, supplier, item, currency, b, shipping, dest, quote_id=None):
    order = {"id": new_id("ord_"), "ref": _ref(), "buyer_id": member["user_id"], "buyer_code": member.get("public_code"),
             "supplier_id": supplier["id"], "supplier_code": supplier["code"], "item": item, "currency": currency,
             "breakdown": b, "shipping": shipping, "destination": dest, "quote_id": quote_id,
             "status": "pending_payment", "payment_status": "unpaid", "refunded_total": 0, "created_at": now(),
             "timeline": [{"at": now(), "status": "confirmed", "note": f"Order confirmed; commission {b['commission_pct']}% frozen"}]}
    await db.orders.insert_one(dict(order))
    return order


@router.post("/orders")
async def create_order(body: OrderIn, member: dict = Depends(current_member)):
    await _require_buyer(member)
    p = await db.products.find_one({"id": body.product_id, "status": "approved"}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    b, up, opt, supplier, _ = await _quote(p, body.qty, body.country, body.shipping_option_id)
    if supplier.get("marketplace_verification") != "verified" or not supplier.get("order_acceptance"):
        raise HTTPException(400, "This supplier cannot accept orders yet")
    item = {"product_id": p["id"], "title": p["title"], "qty": body.qty, "unit_price": up, "image": (p.get("images") or [None])[0],
            "category": p["category"], "hs_code": p.get("hs_code")}
    shipping = {k: opt[k] for k in ("mode", "origin", "incoterm", "transit_min", "transit_max")}
    order = await _create_order(member, supplier, item, p["currency"], b, shipping,
                                {"country": body.country, "port": body.port, "address": body.address})
    return {"id": order["id"], "ref": order["ref"]}


def _buyer_view(o):
    o.pop("buyer_id", None)
    return o


@router.get("/orders")
async def my_orders(member: dict = Depends(current_member)):
    return await db.orders.find({"buyer_id": member["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(200)


async def _order_access(order_id, member):
    o = await db.orders.find_one({"id": order_id}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Not found")
    if member["role"] == "admin" or o["buyer_id"] == member["user_id"]:
        return o, "buyer" if o["buyer_id"] == member["user_id"] else "admin"
    sup = await db.suppliers.find_one({"user_id": member["user_id"]}, {"_id": 0, "id": 1})
    if sup and sup["id"] == o["supplier_id"]:
        return o, "supplier"
    raise HTTPException(404, "Not found")


@router.get("/orders/{order_id}")
async def order_detail(order_id: str, member: dict = Depends(current_member)):
    o, as_ = await _order_access(order_id, member)
    pays = await db.payments.find({"order_id": order_id}, {"_id": 0, "phone": 0}).sort("created_at", -1).to_list(50)
    disputes = await db.disputes.find({"order_id": order_id}, {"_id": 0}).to_list(20)
    refunds = await db.refunds.find({"order_id": order_id}, {"_id": 0}).to_list(20)
    if as_ == "supplier":
        o.pop("buyer_id", None)
        if o.get("contact"):
            o["contact"] = {k: o["contact"][k] for k in ("name", "city", "state", "address", "postal_code")}
        pays = [{k: p.get(k) for k in ("id", "status", "method_type", "created_at")} for p in pays]
    return {**o, "viewer": as_, "payments": pays, "disputes": disputes, "refunds": refunds}


@router.post("/orders/{order_id}/confirm-delivery")
async def confirm_delivery(order_id: str, member: dict = Depends(current_member)):
    r = await db.orders.update_one({"id": order_id, "buyer_id": member["user_id"], "status": "delivered"},
                                   {"$set": {"status": "completed", "completed_at": now()},
                                    "$push": {"timeline": {"at": now(), "status": "completed", "note": "Buyer confirmed receipt"}}})
    if not r.modified_count:
        raise HTTPException(409, "Order is not delivered yet")
    return {"ok": True}


@router.get("/orders/{order_id}/summary.pdf")
async def order_summary_pdf(order_id: str, member: dict = Depends(current_member)):
    o, _ = await _order_access(order_id, member)
    return Response(order_pdf(o), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{o["ref"]}.pdf"'})


@router.get("/payments/{payment_id}/instructions.pdf")
async def bank_instructions(payment_id: str, member: dict = Depends(current_member)):
    p = await db.payments.find_one({"id": payment_id, "buyer_id": member["user_id"], "method_type": "bank_transfer"}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    return Response(bank_pdf(p, await bank_account_for(p)), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="R2MiLe-{p["reference"]}.pdf"'})


async def bank_account_for(p):
    settings = await get_settings()
    o = await db.orders.find_one({"id": p["order_id"]}, {"_id": 0, "destination": 1})
    m = await db.markets.find_one({"code": o["destination"]["country"]}, {"_id": 0, "currency": 1})
    for b in settings.get("bank_accounts", []):
        if (m["currency"] if b["currency"] == "local" else b["currency"]) == p["currency"]:
            return b
    raise HTTPException(400, "No bank account configured for this currency")


@router.get("/payments/{payment_id}/bank-details")
async def bank_details(payment_id: str, member: dict = Depends(current_member)):
    p = await db.payments.find_one({"id": payment_id, "buyer_id": member["user_id"], "method_type": "bank_transfer"}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    return {"reference": p["reference"], "amount": p["amount"], "currency": p["currency"], "status": p["status"],
            "received_total": p.get("received_total", 0), "bank": await bank_account_for(p)}


# ---------------- disputes ----------------
class DisputeIn(BaseModel):
    reason: str = Field(min_length=3, max_length=120)
    details: str = Field(min_length=5, max_length=3000)


@router.post("/orders/{order_id}/disputes")
async def open_dispute(order_id: str, body: DisputeIn, member: dict = Depends(current_member)):
    o = await db.orders.find_one({"id": order_id, "buyer_id": member["user_id"]}, {"_id": 0})
    if not o:
        raise HTTPException(404, "Not found")
    if o["payment_status"] not in ("paid", "partially_refunded"):
        raise HTTPException(409, "Disputes can be opened on paid orders")
    d = {"id": new_id("dsp_"), "order_id": order_id, "order_ref": o["ref"], "buyer_id": member["user_id"],
         "supplier_id": o["supplier_id"], "reason": body.reason, "details": mask_contacts(body.details),
         "status": "open", "resolution": None, "created_at": now()}
    await db.disputes.insert_one(dict(d))
    await db.orders.update_one({"id": order_id}, {"$set": {"disputed": True},
                               "$push": {"timeline": {"at": now(), "status": "dispute_opened", "note": body.reason}}})
    return {"id": d["id"]}


# ---------------- RFQs ----------------
class RfqIn(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    category: str
    product_id: str | None = None
    specs: str = Field(min_length=5, max_length=5000)
    quantity: int = Field(ge=1)
    unit: str = "pcs"
    country: str
    port: str = ""
    incoterm: str = "CIF"
    target_price: float | None = None
    target_currency: str = "USD"
    origin_pref: Literal["any", "CN", "EU"] = "any"
    needed_by: str = ""


@router.post("/rfqs")
async def create_rfq(body: RfqIn, member: dict = Depends(current_member)):
    await _require_buyer(member)
    if body.incoterm not in INCOTERMS:
        raise HTTPException(400, "Unknown Incoterm")
    r = {"id": new_id("rfq_"), "ref": f"RFQ-{secrets.token_hex(3).upper()}", "buyer_id": member["user_id"],
         "buyer_code": member.get("public_code"), **body.model_dump(), "specs": mask_contacts(body.specs),
         "status": "open", "created_at": now()}
    await db.rfqs.insert_one(dict(r))
    return {"id": r["id"], "ref": r["ref"]}


@router.get("/rfqs")
async def my_rfqs(member: dict = Depends(current_member)):
    rfqs = await db.rfqs.find({"buyer_id": member["user_id"]}, {"_id": 0}).sort("created_at", -1).to_list(100)
    for r in rfqs:
        r["quote_count"] = await db.quotes.count_documents({"rfq_id": r["id"]})
    return rfqs


@router.get("/rfqs/{rid}")
async def rfq_detail(rid: str, member: dict = Depends(current_member)):
    r = await db.rfqs.find_one({"id": rid, "buyer_id": member["user_id"]}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Not found")
    r["quotes"] = await db.quotes.find({"rfq_id": rid}, {"_id": 0, "supplier_user_id": 0}).to_list(50)
    return r


class AcceptIn(BaseModel):
    address: str = ""


@router.post("/quotes/{qid}/accept")
async def accept_quote(qid: str, body: AcceptIn, member: dict = Depends(current_member)):
    q = await db.quotes.find_one({"id": qid}, {"_id": 0})
    r = await db.rfqs.find_one({"id": q["rfq_id"], "buyer_id": member["user_id"]}, {"_id": 0}) if q else None
    if not r or q["status"] != "submitted":
        raise HTTPException(404, "Not found")
    if q.get("valid_until") and q["valid_until"] < now()[:10]:
        raise HTTPException(409, "Quotation has expired")
    supplier = await db.suppliers.find_one({"id": q["supplier_id"]}, {"_id": 0})
    if supplier.get("marketplace_verification") != "verified" or not supplier.get("order_acceptance"):
        raise HTTPException(409, "This supplier cannot accept orders right now")
    market = await db.markets.find_one({"code": r["country"], "active": True}, {"_id": 0})
    if not market:
        raise HTTPException(400, "Destination market is not active")
    settings = await get_settings()
    rates = (await get_rates())["rates"]
    rate, src = commission_rate(settings, supplier, r["category"], r["country"])
    b = breakdown(currency=q["currency"], product_value=q["unit_price"] * r["quantity"], freight=q["freight_cost"],
                  settings=settings, market=market, rates=rates, rate_pct=rate, rate_source=src, incoterm=q["incoterm"])
    item = {"product_id": r.get("product_id"), "title": r["title"], "qty": r["quantity"], "unit_price": q["unit_price"],
            "image": None, "category": r["category"], "hs_code": None}
    shipping = {"mode": q["shipping_mode"], "origin": q["origin"], "incoterm": q["incoterm"],
                "transit_min": q["transit_min"], "transit_max": q["transit_max"]}
    order = await _create_order(member, supplier, item, q["currency"], b, shipping,
                                {"country": r["country"], "port": r["port"], "address": body.address}, quote_id=qid)
    await db.quotes.update_one({"id": qid}, {"$set": {"status": "accepted"}})
    await db.quotes.update_many({"rfq_id": r["id"], "id": {"$ne": qid}, "status": "submitted"}, {"$set": {"status": "declined"}})
    await db.rfqs.update_one({"id": r["id"]}, {"$set": {"status": "awarded", "order_id": order["id"]}})
    if q.get("supplier_user_id"):
        await notify(q["supplier_user_id"], f"Your quotation for {r['ref']} was accepted.", "/supplier")
    return {"id": order["id"], "ref": order["ref"]}


# ---------------- messages ----------------
class MsgIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)


async def _thread_access(kind, oid, member):
    if kind == "order":
        _, role = await _order_access(oid, member)
        return role
    r = await db.rfqs.find_one({"id": oid}, {"_id": 0})
    if not r:
        raise HTTPException(404, "Not found")
    if member["role"] == "admin":
        return "admin"
    if r["buyer_id"] == member["user_id"]:
        return "buyer"
    sup = await db.suppliers.find_one({"user_id": member["user_id"], "marketplace_verification": "verified"}, {"_id": 0})
    if sup:
        return "supplier"
    raise HTTPException(404, "Not found")


@router.get("/threads/{kind}/{oid}")
async def get_thread(kind: Literal["order", "rfq"], oid: str, member: dict = Depends(current_member)):
    role = await _thread_access(kind, oid, member)
    q = {"thread": f"{kind}:{oid}"}
    if kind == "rfq" and role == "supplier":
        sup = await db.suppliers.find_one({"user_id": member["user_id"]}, {"_id": 0, "id": 1})
        q["$or"] = [{"supplier_id": sup["id"]}, {"sender_role": {"$in": ["buyer", "admin"]}}]
    return await db.messages.find(q, {"_id": 0, "sender_id": 0}).sort("created_at", 1).to_list(500)


@router.post("/threads/{kind}/{oid}")
async def post_message(kind: Literal["order", "rfq"], oid: str, body: MsgIn, member: dict = Depends(current_member)):
    role = await _thread_access(kind, oid, member)
    sup = await db.suppliers.find_one({"user_id": member["user_id"]}, {"_id": 0, "id": 1, "code": 1}) if role == "supplier" else None
    label = sup["code"] if sup else ("R2MiLe Trade Desk" if role == "admin" else member.get("public_code") or "Buyer")
    msg = {"id": new_id("msg_"), "thread": f"{kind}:{oid}", "sender_id": member["user_id"], "sender_role": role,
           "sender_label": label, "supplier_id": sup["id"] if sup else None, "text": mask_contacts(body.text), "created_at": now()}
    await db.messages.insert_one(dict(msg))
    msg.pop("sender_id")
    return msg
