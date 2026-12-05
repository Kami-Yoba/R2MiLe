import os
import secrets
from datetime import datetime, timezone, timedelta

import httpx
import stripe
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from core import db, now, new_id, money, convert, get_rates, get_settings, ledger_post, notify, current_member, \
    ZERO_DECIMAL, log

router = APIRouter(prefix="/api")
stripe.api_key = os.environ.get("STRIPE_SECRET_KEY")
OPEN = ["initiated", "pending", "awaiting_transfer", "underpaid"]


def provider_configured(pid: str) -> bool:
    env = {"stripe": "STRIPE_SECRET_KEY", "flutterwave": "FLW_SECRET_KEY", "paystack": "PAYSTACK_SECRET_KEY"}.get(pid)
    return True if pid == "bank_transfer" else bool(env and os.environ.get(env))


IMPLEMENTED = {"stripe", "flutterwave", "bank_transfer"}


# ---------------- provider adapters ----------------
class StripeAdapter:
    id = "stripe"

    async def initiate(self, payment, order, body):
        mult = 1 if payment["currency"] in ZERO_DECIMAL else 100
        kwargs = dict(
            mode="payment",
            line_items=[{"quantity": 1, "price_data": {"currency": payment["currency"].lower(),
                         "unit_amount": int(round(payment["amount"] * mult)),
                         "product_data": {"name": f"R2MiLe order {order['ref']}"}}}],
            success_url=f"{body.origin_url}/payment/return?payment_id={payment['id']}",
            cancel_url=f"{body.origin_url}/payment/return?payment_id={payment['id']}&cancelled=1",
            metadata={"payment_id": payment["id"], "order_id": order["id"]},
            client_reference_id=payment["id"],
        )
        try:
            session = stripe.checkout.Session.create(**kwargs, idempotency_key=payment["id"])
        except stripe.error.StripeError as e:
            raise HTTPException(400, f"Card payment unavailable: {e.user_message or 'provider error'}")
        return {"provider_ref": session.id, "redirect_url": session.url, "status": "pending"}

    async def verify(self, payment):
        s = stripe.checkout.Session.retrieve(payment["provider_ref"])
        mult = 1 if payment["currency"] in ZERO_DECIMAL else 100
        if s.payment_status == "paid":
            return {"status": "successful", "amount": (s.amount_total or 0) / mult, "currency": s.currency.upper(),
                    "extra": {"payment_intent": s.payment_intent}}
        if s.status == "expired":
            return {"status": "expired"}
        return {"status": "pending"}

    async def refund(self, payment, amount):
        mult = 1 if payment["currency"] in ZERO_DECIMAL else 100
        pi = (payment.get("extra") or {}).get("payment_intent")
        r = stripe.Refund.create(payment_intent=pi, amount=int(round(amount * mult)))
        return {"provider_ref": r.id, "status": "completed" if r.status == "succeeded" else r.status}


class FlutterwaveAdapter:
    id = "flutterwave"
    BASE = "https://api.flutterwave.com"

    async def _call(self, method, path, **kw):
        headers = {"Authorization": f"Bearer {os.environ['FLW_SECRET_KEY']}", "Content-Type": "application/json"}
        async with httpx.AsyncClient(base_url=self.BASE, timeout=28) as c:
            r = await c.request(method, path, headers=headers, **kw)
        data = r.json() if r.content else {}
        if r.status_code >= 400:
            raise HTTPException(502, f"Mobile Money provider error: {data.get('message', 'request failed')}")
        return data

    async def initiate(self, payment, order, body):
        country = order["destination"]["country"]
        path = {"CM": "mobile_money_franco", "CI": "mobile_money_franco", "GH": "mobile_money_ghana", "KE": "mpesa"}.get(country)
        if not path:
            raise HTTPException(400, "Mobile Money is not supported for this country")
        payload = {"amount": payment["amount"], "currency": payment["currency"], "phone_number": payment["phone"],
                   "email": body.email, "tx_ref": payment["id"], "network": payment["network"],
                   "fullname": body.fullname or "R2MiLe buyer",
                   "redirect_url": f"{body.origin_url}/payment/return?payment_id={payment['id']}"}
        if country in ("CM", "CI"):
            payload["country"] = country
        res = await self._call("POST", f"/v3/charges?type={path}", json=payload)
        data = res.get("data") or {}
        auth = (res.get("meta") or {}).get("authorization") or {}
        return {"provider_ref": str(data.get("id") or ""), "status": "pending",
                "redirect_url": auth.get("redirect") or auth.get("redirect_url") or data.get("auth_url"),
                "instruction": auth.get("note") or "Approve the payment prompt on your phone with your Mobile Money PIN."}

    async def verify(self, payment):
        if payment.get("provider_ref"):
            res = await self._call("GET", f"/v3/transactions/{int(payment['provider_ref'])}/verify")
        else:
            res = await self._call("GET", "/v3/transactions/verify_by_reference", params={"tx_ref": payment["id"]})
        tx = res.get("data") or {}
        if tx.get("tx_ref") != payment["id"]:
            return {"status": "pending"}
        st = tx.get("status")
        if st == "successful":
            return {"status": "successful", "amount": float(tx.get("amount", 0)), "currency": tx.get("currency"),
                    "extra": {"flw_id": tx.get("id")}}
        return {"status": "failed" if st == "failed" else "pending"}

    async def refund(self, payment, amount):
        fid = (payment.get("extra") or {}).get("flw_id") or payment["provider_ref"]
        res = await self._call("POST", f"/v3/transactions/{fid}/refund", json={"amount": amount})
        d = res.get("data") or {}
        return {"provider_ref": str(d.get("id", "")), "status": "completed" if d.get("status") == "completed" else "pending"}


class BankTransferAdapter:
    id = "bank_transfer"

    async def initiate(self, payment, order, body):
        return {"provider_ref": payment["reference"], "status": "awaiting_transfer"}

    async def verify(self, payment):
        return {"status": "pending"}  # verified only via reconciled bank receipts

    async def refund(self, payment, amount):
        return {"provider_ref": "", "status": "pending_manual"}


ADAPTERS = {"stripe": StripeAdapter(), "flutterwave": FlutterwaveAdapter(), "bank_transfer": BankTransferAdapter()}


# ---------------- checkout options ----------------
async def _market(code):
    m = await db.markets.find_one({"code": code}, {"_id": 0})
    if not m or not m.get("active"):
        raise HTTPException(400, "Destination market is not active")
    return m


async def checkout_options(order: dict, currency: str) -> dict:
    market = await _market(order["destination"]["country"])
    settings = await get_settings()
    fx = await get_rates()
    rates = fx["rates"]
    allowed = {market["currency"] if c == "local" else c for c in settings.get("payable_currencies", ["local"])}
    if currency not in allowed:
        raise HTTPException(400, "Currency not accepted for this market")
    due = order["breakdown"]["amount_due"]
    oc = order["currency"]
    markup = settings.get("fx_markup_pct", 0) if currency != oc else 0
    rate = convert(1, oc, currency, rates) * (1 + markup / 100)
    base = money(due * rate, currency)
    usd = convert(due, oc, "USD", rates)
    th = settings.get("thresholds", {})
    providers = {p["id"]: p async for p in db.providers.find({}, {"_id": 0})}
    banks = [b for b in settings.get("bank_accounts", []) if (market["currency"] if b["currency"] == "local" else b["currency"]) == currency]
    methods = []
    for m in market["methods"]:
        p = providers.get(m["provider"], {})
        if not (m.get("enabled") and p.get("enabled") and m["provider"] in IMPLEMENTED and provider_configured(m["provider"])):
            continue
        if usd < (m.get("min_usd") or 0) or (m.get("max_usd") and usd > m["max_usd"]):
            continue
        if usd >= th.get("bank_only_from_usd", float("inf")) and m["type"] != "bank_transfer":
            continue
        if m["type"] == "card" and usd > th.get("card_max_usd", float("inf")):
            continue
        if m["type"] == "mobile_money" and (usd > th.get("mobile_money_max_usd", float("inf")) or currency != market["currency"]):
            continue
        if m["type"] == "bank_transfer" and not banks:
            continue
        fee = money(base * (m.get("fee_pct") or 0) / 100, currency)
        methods.append({**m, "fee": fee, "total": money(base + fee, currency),
                        "recommended": m["type"] == "bank_transfer" and usd >= th.get("bank_recommended_from_usd", float("inf"))})
    return {"order_currency": oc, "amount_due_order_currency": due, "currency": currency, "rate": rate,
            "fx_markup_pct": markup, "rate_timestamp": fx["fetched_at"], "rate_source": fx["source"], "base_amount": base,
            "amount_usd": money(usd, "USD"), "methods": methods, "phone": {"dial": market["dial"], "digits": market["phone_digits"]},
            "accepted_currencies": sorted(allowed)}


class PayIn(BaseModel):
    method_id: str
    currency: str
    origin_url: str
    phone: str | None = None
    email: str | None = None
    fullname: str | None = None


async def _own_order(order_id, member):
    order = await db.orders.find_one({"id": order_id, "buyer_id": member["user_id"]}, {"_id": 0})
    if not order:
        raise HTTPException(404, "Not found")
    return order


@router.get("/orders/{order_id}/checkout-options")
async def get_options(order_id: str, currency: str, member: dict = Depends(current_member)):
    order = await _own_order(order_id, member)
    return await checkout_options(order, currency)


@router.post("/orders/{order_id}/pay")
async def pay(order_id: str, body: PayIn, member: dict = Depends(current_member)):
    order = await _own_order(order_id, member)
    if order["payment_status"] not in ("unpaid", "failed"):
        raise HTTPException(409, "This order is already paid or has a payment in progress")
    if not order.get("contact"):
        raise HTTPException(400, "Add your contact and delivery details before paying")
    await expire_stale(order_id)
    if await db.payments.find_one({"order_id": order_id, "status": {"$in": OPEN}}):
        raise HTTPException(409, "A payment is already in progress. Cancel it before choosing another method.")
    opts = await checkout_options(order, body.currency)
    method = next((m for m in opts["methods"] if m["id"] == body.method_id), None)
    if not method:
        raise HTTPException(400, "This payment method is not available for this order")
    phone = None
    if method["type"] == "mobile_money":
        digits = "".join(ch for ch in (body.phone or "") if ch.isdigit())
        dial = opts["phone"]["dial"].lstrip("+")
        if digits.startswith(dial):
            digits = digits[len(dial):]
        digits = digits.lstrip("0") if len(digits) > opts["phone"]["digits"] else digits
        if len(digits) != opts["phone"]["digits"]:
            raise HTTPException(400, f"Enter a valid {opts['phone']['digits']}-digit number after {opts['phone']['dial']}")
        phone = dial + digits
    pid = new_id("pay_")
    payment = {
        "id": pid, "order_id": order_id, "order_ref": order["ref"], "buyer_id": member["user_id"],
        "provider": method["provider"], "method_id": method["id"], "method_type": method["type"],
        "method_label": method["label"], "network": method.get("network"), "phone": phone,
        "order_currency": order["currency"], "amount_order_currency": order["breakdown"]["amount_due"],
        "currency": body.currency, "fx_rate": opts["rate"], "fx_timestamp": opts["rate_timestamp"],
        "fx_markup_pct": opts["fx_markup_pct"], "base_amount": opts["base_amount"], "fee": method["fee"],
        "amount": method["total"], "received_total": 0.0, "status": "initiated", "created_at": now(),
        "reference": f"R2M{order['ref'][-6:]}{secrets.token_hex(2).upper()}" if method["type"] == "bank_transfer" else None,
        "events": [{"at": now(), "event": "initiated"}],
    }
    await db.payments.insert_one(dict(payment))
    try:
        res = await ADAPTERS[method["provider"]].initiate(payment, order, body)
    except HTTPException:
        await db.payments.update_one({"id": pid}, {"$set": {"status": "failed"}, "$push": {"events": {"at": now(), "event": "initiation_failed"}}})
        raise
    await db.payments.update_one({"id": pid}, {"$set": {"status": res["status"], "provider_ref": res.get("provider_ref")},
                                               "$push": {"events": {"at": now(), "event": res["status"]}}})
    await db.orders.update_one({"id": order_id}, {"$set": {"payment_status": "pending", "status": "payment_pending"},
                                                  "$push": {"timeline": {"at": now(), "status": "payment_pending",
                                                            "note": f"{method['label']} payment started"}}})
    return {"payment_id": pid, "status": res["status"], "redirect_url": res.get("redirect_url"),
            "instruction": res.get("instruction"), "reference": payment["reference"], "amount": payment["amount"],
            "currency": payment["currency"]}


async def expire_stale(order_id: str):
    settings = await get_settings()
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=settings.get("mobile_money_timeout_min", 15))).isoformat()
    async for p in db.payments.find({"order_id": order_id, "method_type": {"$in": ["mobile_money", "card"]},
                                     "status": {"$in": ["initiated", "pending"]}, "created_at": {"$lt": cutoff}}, {"_id": 0}):
        await check_payment(p)
        await db.payments.update_one({"id": p["id"], "status": {"$in": ["initiated", "pending"]}},
                                     {"$set": {"status": "expired"}, "$push": {"events": {"at": now(), "event": "timed_out"}}})
    await _sync_order_unpaid(order_id)


async def _sync_order_unpaid(order_id):
    if await db.payments.find_one({"order_id": order_id, "status": {"$in": OPEN}}):
        return
    await db.orders.update_one({"id": order_id, "payment_status": "pending"},
                               {"$set": {"payment_status": "unpaid", "status": "pending_payment"}})


async def check_payment(p: dict) -> dict:
    if p["status"] not in ("initiated", "pending"):
        return p
    try:
        res = await ADAPTERS[p["provider"]].verify(p)
    except Exception as exc:
        log.warning("verify failed %s: %s", p["id"], exc)
        return p
    if res["status"] == "successful":
        await mark_verified(p, res["amount"], res["currency"], res.get("extra"))
    elif res["status"] in ("failed", "expired"):
        await db.payments.update_one({"id": p["id"], "status": {"$in": ["initiated", "pending"]}},
                                     {"$set": {"status": res["status"]}, "$push": {"events": {"at": now(), "event": res["status"]}}})
        await _sync_order_unpaid(p["order_id"])
        await notify(p["buyer_id"], f"Payment for order {p['order_ref']} {res['status']}. You can retry.", f"/orders/{p['order_id']}")
    return await db.payments.find_one({"id": p["id"]}, {"_id": 0})


async def mark_verified(p: dict, received: float, currency: str, extra=None):
    """Idempotent: verified funds move payment+order to paid exactly once and post the ledger."""
    if currency != p["currency"]:
        await db.payments.update_one({"id": p["id"]}, {"$set": {"status": "investigation", "note": "currency mismatch"}})
        return
    settings = await get_settings()
    tol = settings.get("bank_tolerance_pct", 0.5) / 100
    if received < p["amount"] * (1 - tol):
        await db.payments.update_one({"id": p["id"]}, {"$set": {"status": "underpaid", "received_total": received}})
        await notify(p["buyer_id"], f"We received {received} {currency} of {p['amount']} for {p['order_ref']}. Please pay the balance.", f"/orders/{p['order_id']}")
        return
    upd = await db.payments.update_one({"id": p["id"], "status": {"$nin": ["verified", "duplicate", "refunded"]}},
                                       {"$set": {"status": "verified", "received_total": received, "verified_at": now(),
                                                 "extra": extra or p.get("extra"),
                                                 "overpaid": money(max(0, received - p["amount"]), currency)},
                                        "$push": {"events": {"at": now(), "event": "verified"}}})
    if upd.modified_count == 0:
        return
    order = await db.orders.find_one({"id": p["order_id"]}, {"_id": 0})
    paid = await db.orders.update_one({"id": order["id"], "payment_status": {"$ne": "paid"}},
                                      {"$set": {"payment_status": "paid", "status": "paid", "paid_payment_id": p["id"],
                                                "paid_at": now(), "ledger_currency": currency},
                                       "$push": {"timeline": {"at": now(), "status": "paid",
                                                 "note": f"Payment verified ({p['method_label']})"}}})
    if paid.modified_count == 0:
        await db.payments.update_one({"id": p["id"]}, {"$set": {"status": "duplicate"}})
        await notify(p["buyer_id"], f"Duplicate payment detected on {p['order_ref']}; our team will refund it.", f"/orders/{p['order_id']}")
        return
    r = p["fx_rate"]
    b = order["breakdown"]
    commission = money(b["commission"] * r, currency)
    entitlement = money(p["base_amount"] - commission, currency)
    lines = [(f"clearing:{p['provider']}", received, 0), (f"supplier_payable:{order['supplier_id']}", 0, entitlement),
             ("commission_revenue", 0, commission), ("payment_fees", 0, p["fee"])]
    over = money(received - entitlement - commission - p["fee"], currency)
    if over > 0:
        lines.append((f"buyer_credit:{order['buyer_id']}", 0, over))
    elif over < 0:
        lines.append(("bank_fx_shortfall", -over, 0))
    await ledger_post(f"pay:{p['id']}", order["id"], currency, lines, f"Payment {p['id']} fx {r:.6f}")
    await db.orders.update_one({"id": order["id"]}, {"$set": {"ledger": {"currency": currency, "commission": commission,
                                                                         "supplier_entitlement": entitlement, "fee": p["fee"],
                                                                         "received": received}}})
    await notify(order["buyer_id"], f"Payment verified for order {order['ref']}.", f"/orders/{order['id']}")
    sup = await db.suppliers.find_one({"id": order["supplier_id"]}, {"_id": 0, "user_id": 1})
    if sup and sup.get("user_id"):
        await notify(sup["user_id"], f"Order {order['ref']} is paid. Start production.", "/supplier")


@router.get("/payments/{payment_id}")
async def payment_status(payment_id: str, member: dict = Depends(current_member)):
    p = await db.payments.find_one({"id": payment_id, "buyer_id": member["user_id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    p = await check_payment(p)
    p.pop("phone", None)
    return p


@router.post("/payments/{payment_id}/cancel")
async def cancel_payment(payment_id: str, member: dict = Depends(current_member)):
    p = await db.payments.find_one({"id": payment_id, "buyer_id": member["user_id"]}, {"_id": 0})
    if not p:
        raise HTTPException(404, "Not found")
    p = await check_payment(p)
    if p["status"] == "verified":
        raise HTTPException(409, "Payment already verified")
    if p["status"] == "underpaid":
        raise HTTPException(409, "Funds were partly received; contact support to resolve")
    await db.payments.update_one({"id": p["id"], "status": {"$in": ["initiated", "pending", "awaiting_transfer"]}},
                                 {"$set": {"status": "cancelled"}, "$push": {"events": {"at": now(), "event": "cancelled_by_buyer"}}})
    await db.orders.update_one({"id": p["order_id"]}, {"$push": {"timeline": {"at": now(), "status": "pending_payment",
                               "note": f"{p['method_label']} payment cancelled by buyer"}}})
    await _sync_order_unpaid(p["order_id"])
    return {"ok": True}


# ---------------- webhooks ----------------
@router.post("/stripe/webhook")
async def stripe_webhook(request: Request):
    try:
        event = stripe.Webhook.construct_event(await request.body(), request.headers.get("stripe-signature", ""),
                                               os.environ.get("STRIPE_WEBHOOK_SECRET", ""))
    except Exception:
        raise HTTPException(400, "Invalid signature")
    obj = event["data"]["object"]
    if event["type"].startswith("checkout.session"):
        pid = (obj.get("metadata") or {}).get("payment_id")
        p = await db.payments.find_one({"id": pid}, {"_id": 0}) if pid else None
        if p:
            await check_payment(p)
    return {"received": True}


@router.post("/flutterwave/webhook")
async def flw_webhook(request: Request):
    supplied = request.headers.get("verif-hash", "")
    expected = os.environ.get("FLW_SECRET_HASH", "")
    if not expected or not secrets.compare_digest(supplied, expected):
        raise HTTPException(401, "Invalid signature")
    data = (await request.json()).get("data") or {}
    p = await db.payments.find_one({"id": data.get("tx_ref")}, {"_id": 0})
    if p:
        if data.get("id") and not p.get("provider_ref"):
            await db.payments.update_one({"id": p["id"]}, {"$set": {"provider_ref": str(data["id"])}})
            p["provider_ref"] = str(data["id"])
        await check_payment(p)  # always re-verified server-side
    return {"received": True}
