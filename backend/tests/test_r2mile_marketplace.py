"""R2MiLe marketplace backend regression suite. Run serially: pytest -n 0 /app/backend/tests"""
import uuid
import pytest
import requests

from conftest import API, hdr, mdb, add_contact

S = {}  # shared state between ordered tests
PHONES = {"CM": "677123456", "NG": "8031234567", "GH": "241234567", "ZA": "821234567", "CI": "0701234567", "KE": "712345678"}
CUR = {"CM": "XAF", "NG": "NGN", "GH": "GHS", "ZA": "ZAR", "CI": "XOF", "KE": "KES"}
DIAL = {"CM": "237", "NG": "234", "GH": "233", "ZA": "27", "CI": "225", "KE": "254"}


def make_order(tok, created, product="prd_tools", qty=200, ship="sh_tools_0", country="CM"):
    r = requests.post(f"{API}/orders", headers=hdr(tok), json={"product_id": product, "qty": qty,
                      "shipping_option_id": ship, "country": country, "port": "Port of Douala", "address": "TEST_addr"})
    assert r.status_code == 200, r.text
    created["orders"].append(r.json()["id"])
    add_contact(tok, r.json()["id"])
    return r.json()["id"]


# ---------- Onboarding per country (currency + phone digit validation) ----------
class TestOnboarding:
    @pytest.mark.parametrize("cc", list(PHONES))
    def test_onboard_country(self, cc, extra_users):
        u = extra_users(f"buyer_{cc.lower()}")
        body = {"account_type": "buyer", "company": f"TEST_{cc} Co", "country": cc, "accept_terms": True}
        bad = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={**body, "phone": f"+{DIAL[cc]}{PHONES[cc]}1"})
        assert bad.status_code == 400, bad.text
        ok = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={**body, "phone": f"+{DIAL[cc]} {PHONES[cc]}"})
        assert ok.status_code == 200, ok.text
        me = requests.get(f"{API}/me", headers=hdr(u["token"])).json()
        assert me["currency"] == CUR[cc] and me["country"] == cc and me["onboarded"] is True
        if cc == "CM":
            S["buyer2"] = u  # second buyer used for authz test

    def test_ci_local_format_with_leading_zero(self, extra_users):
        """CI numbers are 10 digits and start with 0 (e.g. 07 01 23 45 67) - local format without +225."""
        u = extra_users("buyer_ci_local")
        r = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={
            "account_type": "buyer", "company": "TEST_CI local", "country": "CI", "phone": "07 01 23 45 67", "accept_terms": True})
        assert r.status_code == 200, f"CI local-format number rejected: {r.text}"


# ---------- Public catalog anonymity ----------
class TestPublic:
    def test_products_hide_supplier_identity(self):
        items = requests.get(f"{API}/products").json()
        assert len(items) > 0
        for p in items:
            s = p["supplier"]
            assert s["code"].startswith("R2M-")
            for k in ("legal_name", "contact_email", "contact_phone", "user_id", "payout_account"):
                assert k not in s
        one = requests.get(f"{API}/products/{items[0]['id']}").json()["supplier"]
        assert "legal_name" not in one and "contact_email" not in one

    def test_landed_cost_commission_5pct(self):
        r = requests.post(f"{API}/landed-cost", json={"product_id": "prd_tools", "qty": 200, "country": "CM",
                                                      "shipping_option_id": "sh_tools_0", "currency": "XAF"})
        assert r.status_code == 200, r.text
        o = r.json()["original"]
        assert o["commission_pct"] == 5.0
        assert o["commission"] == round(o["product_value"] * 0.05, 2)
        assert r.json()["converted"]["currency"] == "XAF"


# ---------- Authorization ----------
class TestAuthz:
    def test_no_token_401(self):
        assert requests.get(f"{API}/me").status_code == 401
        assert requests.get(f"{API}/orders").status_code == 401

    def test_buyer_admin_403(self, tokens):
        for path in ("/admin/settings", "/admin/orders", "/admin/ledger", "/admin/users"):
            assert requests.get(f"{API}{path}", headers=hdr(tokens["buyer"]["token"])).status_code == 403

    def test_supplier_unverified_blocked(self, tokens):
        st = tokens["supplier"]["token"]
        sup = requests.get(f"{API}/supplier/me", headers=hdr(st)).json()
        S["sup"] = sup
        S["sup_orig"] = {k: sup.get(k) for k in ("marketplace_verification", "payment_verification", "order_acceptance",
                                                 "payout_eligible", "payout_account")}
        if sup["marketplace_verification"] != "verified":
            assert requests.get(f"{API}/supplier/rfqs", headers=hdr(st)).status_code == 403


# ---------- Commission frozen on orders ----------
class TestCommission:
    def test_commission_changes_only_new_orders(self, tokens, created):
        bt, at = tokens["buyer"]["token"], tokens["admin"]["token"]
        orig = requests.get(f"{API}/admin/settings", headers=hdr(at)).json()
        oid1 = make_order(bt, created)
        try:
            assert requests.put(f"{API}/admin/settings", headers=hdr(at), json={"commission_default_pct": 7}).status_code == 200
            lc = requests.post(f"{API}/landed-cost", json={"product_id": "prd_tools", "qty": 200, "country": "CM",
                                                           "shipping_option_id": "sh_tools_0", "currency": "USD"}).json()
            assert lc["original"]["commission_pct"] == 7
            oid2 = make_order(bt, created)
            # category rule beats global
            rules = [{"scope": "category", "key": "Construction & Hardware", "rate_pct": 8}]
            assert requests.put(f"{API}/admin/settings", headers=hdr(at), json={"commission_rules": rules}).status_code == 200
            oid3 = make_order(bt, created)
            # supplier contract beats rules
            assert requests.put(f"{API}/admin/suppliers/sup_cn_ningbo", headers=hdr(at), json={"commission_pct": 9}).status_code == 200
            oid4 = make_order(bt, created)
            got = {o: requests.get(f"{API}/orders/{o}", headers=hdr(bt)).json()["breakdown"] for o in (oid1, oid2, oid3, oid4)}
            assert got[oid1]["commission_pct"] == 5.0
            assert got[oid2]["commission_pct"] == 7
            assert got[oid3]["commission_pct"] == 8 and got[oid3]["commission_source"] == "category"
            assert got[oid4]["commission_pct"] == 9 and got[oid4]["commission_source"] == "contract"
        finally:
            requests.put(f"{API}/admin/suppliers/sup_cn_ningbo", headers=hdr(at), json={"clear_commission": True})
            requests.put(f"{API}/admin/settings", headers=hdr(at), json={
                "commission_default_pct": orig.get("commission_default_pct", 5.0), "commission_rules": orig.get("commission_rules", [])})
        assert requests.get(f"{API}/orders/{oid1}", headers=hdr(bt)).json()["breakdown"]["commission_pct"] == 5.0


# ---------- Checkout options ----------
class TestCheckoutOptions:
    def test_small_order_methods(self, tokens, created):
        bt = tokens["buyer"]["token"]
        oid = make_order(bt, created)
        S["small_oid"] = oid
        r = requests.get(f"{API}/orders/{oid}/checkout-options", params={"currency": "XAF"}, headers=hdr(bt))
        assert r.status_code == 200, r.text
        types = {m["type"] for m in r.json()["methods"]}
        assert {"card", "bank_transfer"} <= types and "mobile_money" not in types
        assert requests.get(f"{API}/orders/{oid}/checkout-options", params={"currency": "GHS"}, headers=hdr(bt)).status_code == 400

    def test_large_order_bank_only(self, tokens, created):
        bt = tokens["buyer"]["token"]
        oid = make_order(bt, created, "prd_machine", 1, "sh_machine_0")
        r = requests.get(f"{API}/orders/{oid}/checkout-options", params={"currency": "XAF"}, headers=hdr(bt)).json()
        assert r["amount_usd"] >= 50000
        assert [m["type"] for m in r["methods"]] == ["bank_transfer"]

    def test_card_hidden_above_card_max(self, tokens, created):
        bt = tokens["buyer"]["token"]
        oid = make_order(bt, created, "prd_robot", 1, "sh_robot_0")
        r = requests.get(f"{API}/orders/{oid}/checkout-options", params={"currency": "EUR"}, headers=hdr(bt)).json()
        assert 10000 < r["amount_usd"] < 50000
        types = [m["type"] for m in r["methods"]]
        assert "card" not in types and "bank_transfer" in types
        assert any(m["recommended"] for m in r["methods"] if m["type"] == "bank_transfer")

    def test_disable_method_in_admin(self, tokens):
        bt, at = tokens["buyer"]["token"], tokens["admin"]["token"]
        cm = next(m for m in requests.get(f"{API}/admin/markets", headers=hdr(at)).json() if m["code"] == "CM")
        orig = [dict(x) for x in cm["methods"]]
        try:
            mod = [{**x, "enabled": False} if x["id"] == "card" else x for x in orig]
            assert requests.put(f"{API}/admin/markets/CM", headers=hdr(at), json={"methods": mod}).status_code == 200
            r = requests.get(f"{API}/orders/{S['small_oid']}/checkout-options", params={"currency": "XAF"}, headers=hdr(bt)).json()
            assert "card" not in [m["id"] for m in r["methods"]]
        finally:
            requests.put(f"{API}/admin/markets/CM", headers=hdr(at), json={"methods": orig})
        r = requests.get(f"{API}/orders/{S['small_oid']}/checkout-options", params={"currency": "XAF"}, headers=hdr(bt)).json()
        assert "card" in [m["id"] for m in r["methods"]]


# ---------- Stripe card ----------
class TestStripe:
    def test_card_redirect_pending(self, tokens, created):
        bt = tokens["buyer"]["token"]
        oid = make_order(bt, created)
        r = requests.post(f"{API}/orders/{oid}/pay", headers=hdr(bt), json={"method_id": "card", "currency": "XAF",
                                                                              "origin_url": "https://example.com"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert "checkout.stripe.com" in d["redirect_url"] and d["status"] == "pending"
        o = requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()
        assert o["payment_status"] == "pending"
        p = requests.get(f"{API}/payments/{d['payment_id']}", headers=hdr(bt)).json()
        assert p["status"] == "pending"
        # second payment while one is open -> 409
        r2 = requests.post(f"{API}/orders/{oid}/pay", headers=hdr(bt), json={"method_id": "bank_transfer", "currency": "XAF",
                                                                               "origin_url": "https://example.com"})
        assert r2.status_code == 409
        assert requests.post(f"{API}/payments/{d['payment_id']}/cancel", headers=hdr(bt)).status_code == 200
        assert requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()["payment_status"] == "unpaid"


# ---------- Bank transfer + reconciliation + ledger ----------
def ledger_balanced(at, oid, prefix):
    rows = [e for e in requests.get(f"{API}/admin/ledger", params={"order_id": oid}, headers=hdr(at)).json()
            if e["event_key"].startswith(prefix)]
    assert rows, f"no ledger rows for {prefix}"
    assert abs(sum(e["debit"] for e in rows) - sum(e["credit"] for e in rows)) < 0.011
    return rows


class TestBankTransfer:
    def test_bank_flow(self, tokens, created):
        bt, at = tokens["buyer"]["token"], tokens["admin"]["token"]
        oid = make_order(bt, created)
        r = requests.post(f"{API}/orders/{oid}/pay", headers=hdr(bt), json={"method_id": "bank_transfer", "currency": "XAF",
                                                                              "origin_url": "https://example.com"})
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["status"] == "awaiting_transfer" and d["reference"]
        assert requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()["payment_status"] == "pending"
        pdf = requests.get(f"{API}/payments/{d['payment_id']}/instructions.pdf", headers=hdr(bt))
        assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
        bd = requests.get(f"{API}/payments/{d['payment_id']}/bank-details", headers=hdr(bt)).json()
        assert bd["reference"] == d["reference"] and bd["currency"] == "XAF"
        amt, ref = d["amount"], d["reference"]
        tx = uuid.uuid4().hex[:8]

        def rc(txid, amount, cur="XAF"):
            res = requests.post(f"{API}/admin/bank-receipts", headers=hdr(at), json={
                "bank_txn_id": f"TEST_{txid}", "amount": amount, "currency": cur, "reference_text": f"pay {ref}",
                "payer_name": "TEST payer", "value_date": "2026-12-03"})
            if res.status_code == 200:
                created["receipts"].append(res.json()["id"])
            return res
        mm = rc(f"{tx}_cur", 10, "EUR")
        assert mm.status_code == 200 and mm.json()["result"] == "currency_mismatch"
        half = round(amt / 2)
        r1 = rc(f"{tx}_1", half)
        assert r1.json()["result"] == "underpaid", r1.text
        assert requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()["payment_status"] != "paid"
        assert rc(f"{tx}_1", half).status_code == 409
        r2 = rc(f"{tx}_2", amt - half)
        assert r2.json()["result"] == "verified", r2.text
        o = requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()
        assert o["payment_status"] == "paid"
        rows = ledger_balanced(at, oid, "pay:")
        clearing = sum(e["debit"] for e in rows if e["account"].startswith("clearing:"))
        assert abs(clearing - amt) < 1
        r3 = rc(f"{tx}_3", 1000)
        assert r3.json()["result"] == "duplicate_payment"
        # fulfilment endpoints of admin on paid order still work
        S["paid_bank_oid"] = oid


# ---------- Supplier verification, products, RFQ, fulfilment, refunds, settlement ----------
class TestSupplierLifecycle:
    def test_01_unverified_cannot_publish(self, tokens):
        st = tokens["supplier"]["token"]
        sup = requests.get(f"{API}/supplier/me", headers=hdr(st)).json()
        S.setdefault("sup", sup)
        S.setdefault("sup_orig", {k: sup.get(k) for k in ("marketplace_verification", "payment_verification",
                                                          "order_acceptance", "payout_eligible", "payout_account")})
        if sup["marketplace_verification"] != "verified":
            r = requests.post(f"{API}/supplier/products", headers=hdr(st), json=self._product())
            assert r.status_code == 403

    @staticmethod
    def _product():
        return {"title": "TEST_ LED Bulb 9W", "category": "Electronics", "description": "TEST product email x@y.com",
                "currency": "USD", "moq": 10, "tiers": [{"min_qty": 10, "unit_price": 50}, {"min_qty": 100, "unit_price": 40}],
                "lead_time_days": 10, "unit_weight_kg": 1, "unit_volume_cbm": 0.01, "images": [],
                "shipping_options": [{"mode": "sea", "origin": "Port of Shenzhen", "incoterm": "CIF", "transit_min": 30,
                                      "transit_max": 40, "cost_per_kg": 1, "min_charge": 100,
                                      "destinations": ["CM", "NG", "GH", "ZA", "CI", "KE"]}]}

    def test_02_admin_verifies_and_product_approval(self, tokens, created):
        st, at = tokens["supplier"]["token"], tokens["admin"]["token"]
        sid = S["sup"]["id"]
        r = requests.put(f"{API}/admin/suppliers/{sid}", headers=hdr(at),
                         json={"marketplace_verification": "verified", "order_acceptance": True})
        assert r.status_code == 200, r.text
        p = requests.post(f"{API}/supplier/products", headers=hdr(st), json=self._product())
        assert p.status_code == 200, p.text
        pid = p.json()["id"]
        created["products"].append(pid)
        assert p.json()["status"] == "pending_review"
        assert pid not in [x["id"] for x in requests.get(f"{API}/products").json()]
        assert requests.put(f"{API}/admin/products/{pid}", headers=hdr(at), json={"status": "approved"}).status_code == 200
        assert pid in [x["id"] for x in requests.get(f"{API}/products", params={"limit": 100}).json()]
        prod = requests.get(f"{API}/products/{pid}").json()
        assert "x@y.com" not in prod["description"]
        S["pid"], S["ship"] = pid, prod["shipping_options"][0]["id"]

    def test_03_rfq_quote_accept(self, tokens, created):
        bt, st = tokens["buyer"]["token"], tokens["supplier"]["token"]
        r = requests.post(f"{API}/rfqs", headers=hdr(bt), json={"title": "TEST_ RFQ solar cables", "category": "Electronics",
                          "specs": "Need 1000m cable, call +237 677 123 456", "quantity": 100, "country": "CM", "incoterm": "CIF"})
        assert r.status_code == 200, r.text
        rid = r.json()["id"]
        created["rfqs"].append(rid)
        rf = requests.get(f"{API}/supplier/rfqs", headers=hdr(st)).json()
        mine = next(x for x in rf if x["id"] == rid)
        assert "buyer_id" not in mine and "677" not in mine["specs"]
        q = requests.post(f"{API}/supplier/rfqs/{rid}/quotes", headers=hdr(st), json={
            "unit_price": 12, "currency": "USD", "moq": 100, "lead_time_days": 15, "shipping_mode": "sea",
            "origin": "Port of Shenzhen", "incoterm": "CIF", "freight_cost": 200, "transit_min": 30, "transit_max": 40,
            "valid_until": "2027-12-31", "notes": "TEST quote"})
        assert q.status_code == 200, q.text
        det = requests.get(f"{API}/rfqs/{rid}", headers=hdr(bt)).json()
        assert len(det["quotes"]) == 1 and "supplier_user_id" not in det["quotes"][0]
        acc = requests.post(f"{API}/quotes/{q.json()['id']}/accept", headers=hdr(bt), json={"address": "TEST"})
        assert acc.status_code == 200, acc.text
        created["orders"].append(acc.json()["id"])
        o = requests.get(f"{API}/orders/{acc.json()['id']}", headers=hdr(bt)).json()
        assert o["breakdown"]["product_value"] == 1200 and o["breakdown"]["commission"] == 60
        assert requests.get(f"{API}/rfqs/{rid}", headers=hdr(bt)).json()["status"] == "awarded"

    def test_04_fulfilment_refund_settlement(self, tokens, created):
        bt, st, at = tokens["buyer"]["token"], tokens["supplier"]["token"], tokens["admin"]["token"]
        oid = make_order(bt, created, S["pid"], 10, S["ship"])
        # fulfilment before paid -> 409
        f = requests.post(f"{API}/supplier/orders/{oid}/fulfilment", headers=hdr(st), json={"status": "in_production"})
        assert f.status_code == 409
        assert requests.post(f"{API}/orders/{oid}/confirm-delivery", headers=hdr(bt)).status_code == 409
        pay = requests.post(f"{API}/orders/{oid}/pay", headers=hdr(bt), json={"method_id": "bank_transfer", "currency": "EUR",
                                                                                "origin_url": "https://example.com"}).json()
        rc = requests.post(f"{API}/admin/bank-receipts", headers=hdr(at), json={
            "bank_txn_id": f"TEST_{uuid.uuid4().hex[:8]}", "amount": pay["amount"], "currency": "EUR",
            "reference_text": pay["reference"], "value_date": "2026-12-03"})
        created["receipts"].append(rc.json()["id"])
        assert rc.json()["result"] == "verified", rc.text
        for s_ in ["in_production", "ready_to_ship", "shipped", "in_transit", "customs_clearance"]:
            assert requests.post(f"{API}/supplier/orders/{oid}/fulfilment", headers=hdr(st),
                                 json={"status": s_, "note": "TEST", "tracking_number": "TRK1"}).status_code == 200
        assert requests.post(f"{API}/supplier/orders/{oid}/fulfilment", headers=hdr(st), json={"status": "shipped"}).status_code == 409
        # supplier order view must not reveal buyer
        so = requests.get(f"{API}/orders/{oid}", headers=hdr(st)).json()
        assert "buyer_id" not in so and so["viewer"] == "supplier"
        d = requests.post(f"{API}/supplier/orders/{oid}/fulfilment", headers=hdr(st), json={"status": "delivered"})
        assert d.status_code == 200, d.text
        S["fulfil_oid"] = oid
        # partial refund (bank -> pending_manual -> complete) after delivery
        rf = requests.post(f"{API}/admin/orders/{oid}/refunds", headers=hdr(at), json={"amount": 50, "reason": "TEST partial"})
        assert rf.status_code == 200 and rf.json()["status"] == "pending_manual", rf.text
        assert requests.post(f"{API}/admin/orders/{oid}/refunds", headers=hdr(at),
                             json={"amount": 10 ** 7, "reason": "TEST too much"}).status_code == 400
        assert requests.post(f"{API}/admin/refunds/{rf.json()['id']}/complete", headers=hdr(at),
                             json={"bank_reference": "TEST_BREF"}).status_code == 200
        rows = ledger_balanced(at, oid, "refund:")
        o = requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()
        assert o["payment_status"] == "partially_refunded" and o["refunded_total"] == 50
        L = o["ledger"]
        comm_rev = sum(e["debit"] for e in rows if e["account"] == "commission_revenue")
        assert abs(comm_rev - round(L["commission"] * 50 / L["received"], 2)) < 0.02

    def test_04b_fulfilment_after_partial_refund(self, tokens, created):
        """Partial refund mid-fulfilment should not freeze the order."""
        bt, st, at = tokens["buyer"]["token"], tokens["supplier"]["token"], tokens["admin"]["token"]
        oid = make_order(bt, created, S["pid"], 10, S["ship"])
        pay = requests.post(f"{API}/orders/{oid}/pay", headers=hdr(bt), json={"method_id": "bank_transfer", "currency": "EUR",
                                                                                "origin_url": "https://example.com"}).json()
        rc = requests.post(f"{API}/admin/bank-receipts", headers=hdr(at), json={
            "bank_txn_id": f"TEST_{uuid.uuid4().hex[:8]}", "amount": pay["amount"], "currency": "EUR",
            "reference_text": pay["reference"], "value_date": "2026-12-03"})
        created["receipts"].append(rc.json()["id"])
        requests.post(f"{API}/supplier/orders/{oid}/fulfilment", headers=hdr(st), json={"status": "in_production"})
        rf = requests.post(f"{API}/admin/orders/{oid}/refunds", headers=hdr(at), json={"amount": 20, "reason": "TEST partial"}).json()
        requests.post(f"{API}/admin/refunds/{rf['id']}/complete", headers=hdr(at), json={"bank_reference": "TEST_B2"})
        d = requests.post(f"{API}/supplier/orders/{oid}/fulfilment", headers=hdr(st), json={"status": "shipped"})
        a = requests.put(f"{API}/admin/orders/{oid}/status", headers=hdr(at), json={"status": "shipped"})
        assert d.status_code == 200 or a.status_code == 200, f"supplier={d.text} admin={a.text}"

    def test_05_confirm_and_settle(self, tokens):
        bt, st, at = tokens["buyer"]["token"], tokens["supplier"]["token"], tokens["admin"]["token"]
        oid = S["fulfil_oid"]
        o = requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()
        assert [t["status"] for t in o["timeline"]].count("in_production") == 1
        if o["status"] == "delivered":
            assert requests.post(f"{API}/orders/{oid}/confirm-delivery", headers=hdr(bt)).status_code == 200
        sid = S["sup"]["id"]
        assert requests.post(f"{API}/admin/orders/{oid}/settlement", headers=hdr(at),
                             json={"partner": "TEST_partner", "partner_reference": "TEST_REF1"}).status_code == 409
        bad = requests.put(f"{API}/admin/suppliers/{sid}", headers=hdr(at), json={"payout_eligible": True})
        assert bad.status_code == 400
        assert requests.put(f"{API}/supplier/me", headers=hdr(st), json={"payout_account": {
            "beneficiary": "TEST_benef", "bank_name": "TEST bank", "account": "000", "currency": "USD", "country": "CN"}}).status_code == 200
        ok = requests.put(f"{API}/admin/suppliers/{sid}", headers=hdr(at), json={"payment_verification": "verified", "payout_eligible": True})
        assert ok.status_code == 200, ok.text
        stl = requests.post(f"{API}/admin/orders/{oid}/settlement", headers=hdr(at),
                            json={"partner": "TEST_partner", "partner_reference": "TEST_REF1"})
        assert stl.status_code == 200, stl.text
        o = requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()
        assert abs(stl.json()["amount"] - (o["ledger"]["supplier_entitlement"] - sum(
            e["debit"] for e in requests.get(f"{API}/admin/ledger", params={"order_id": oid}, headers=hdr(at)).json()
            if e["event_key"].startswith("refund:") and e["account"].startswith("supplier_payable")))) < 0.02
        assert requests.post(f"{API}/admin/orders/{oid}/refunds", headers=hdr(at), json={"amount": 1, "reason": "TEST"}).status_code == 409

    def test_06_messages_masked_and_cross_buyer(self, tokens):
        bt = tokens["buyer"]["token"]
        oid = S["fulfil_oid"]
        m = requests.post(f"{API}/threads/order/{oid}", headers=hdr(bt), json={"text": "mail me a.b@test.com or +237 677 123 456 wa.me/123"})
        assert m.status_code == 200
        t = m.json()["text"]
        assert "a.b@test.com" not in t and "677 123 456" not in t and "wa.me" not in t
        b2 = S.get("buyer2")
        if b2:
            assert requests.get(f"{API}/orders/{oid}", headers=hdr(b2["token"])).status_code == 404
            assert requests.get(f"{API}/threads/order/{oid}", headers=hdr(b2["token"])).status_code == 404
            assert requests.get(f"{API}/orders/{oid}/checkout-options", params={"currency": "XAF"},
                                headers=hdr(b2["token"])).status_code == 404

    def test_99_restore_supplier(self, tokens):
        at = tokens["admin"]["token"]
        o = S["sup_orig"]
        mdb.suppliers.update_one({"id": S["sup"]["id"]}, {"$set": o})
        assert requests.get(f"{API}/supplier/me", headers=hdr(tokens["supplier"]["token"])).json()["marketplace_verification"] == o["marketplace_verification"]
