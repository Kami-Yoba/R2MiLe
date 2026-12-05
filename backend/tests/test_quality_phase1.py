"""Phase 1 product quality classification, verification levels, catalog filters, onboarding terms, CI phone.
Run serially: pytest -n 0 /app/backend/tests/test_quality_phase1.py (temporarily verifies the test supplier, restores it)."""
import base64
import copy

import pytest
import requests

from conftest import API, hdr, mdb

S = {}
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
SUP_ID = "sup_e58d6fbbb05c"


def base(**kw):
    p = {"title": "TEST_ Q Phone X", "category": "Electronics", "description": "TEST quality classified product",
         "currency": "USD", "moq": 10, "tiers": [{"min_qty": 10, "unit_price": 50}], "lead_time_days": 10,
         "unit_weight_kg": 1, "unit_volume_cbm": 0.01, "images": [],
         "shipping_options": [{"mode": "sea", "origin": "Port of Shenzhen", "incoterm": "CIF", "transit_min": 30,
                               "transit_max": 40, "cost_per_kg": 1, "min_charge": 100,
                               "destinations": ["CM", "NG", "GH", "ZA", "CI", "KE"]},
                              {"mode": "air", "origin": "Shenzhen Airport", "incoterm": "DAP", "transit_min": 5,
                               "transit_max": 9, "cost_per_kg": 6, "min_charge": 50, "destinations": ["CM", "NG"]}]}
    p.update(kw)
    return p


def up_photo(tok, created):
    r = requests.post(f"{API}/files", headers=hdr(tok), files={"file": ("TEST_q.png", PNG, "image/png")},
                      data={"purpose": "product_photo"}, timeout=120)
    assert r.status_code == 200, r.text
    created.setdefault("files", []).append(r.json()["id"])
    return r.json()["url"]


# Setup: verify supplier temporarily
def test_00_setup(tokens, created):
    S["orig"] = mdb.suppliers.find_one({"id": SUP_ID}, {"_id": 0, "marketplace_verification": 1, "order_acceptance": 1})
    mdb.suppliers.update_one({"id": SUP_ID}, {"$set": {"marketplace_verification": "verified", "order_acceptance": True}})
    st = tokens["supplier"]["token"]
    S["photos"] = [up_photo(st, created), up_photo(st, created)]


# Product validation rules
class TestProductValidation:
    @pytest.mark.parametrize("cond,grade", [("used", "new_sealed"), ("refurbished", "A"), ("new", "certified_refurbished"),
                                            ("bogus", "A"), ("used", "B")])
    def test_grade_condition_mismatch_400(self, tokens, cond, grade):
        r = requests.post(f"{API}/supplier/products", headers=hdr(tokens["supplier"]["token"]),
                          json=base(condition=cond, grade=grade, condition_notes="Minor scratches on back", images=S["photos"]))
        assert r.status_code == 400, r.text

    def test_used_needs_notes(self, tokens):
        r = requests.post(f"{API}/supplier/products", headers=hdr(tokens["supplier"]["token"]),
                          json=base(condition="used", grade="A", condition_notes="short", images=S["photos"]))
        assert r.status_code == 400

    def test_used_needs_two_photos(self, tokens):
        r = requests.post(f"{API}/supplier/products", headers=hdr(tokens["supplier"]["token"]),
                          json=base(condition="used", grade="A", condition_notes="Minor scratches on back", images=S["photos"][:1]))
        assert r.status_code == 400

    def test_refurb_needs_notes(self, tokens):
        r = requests.post(f"{API}/supplier/products", headers=hdr(tokens["supplier"]["token"]),
                          json=base(condition="refurbished", grade="certified_refurbished", images=S["photos"]))
        assert r.status_code == 400

    def test_create_used_ok_and_supplier_cannot_set_level(self, tokens, created):
        st = tokens["supplier"]["token"]
        body = base(title="TEST_ Q Used Galaxy", condition="used", grade="A+", brand="TESTBRANDZ", model="TESTMODELQ9",
                    warranty="3 months", condition_notes="Light scratches on the frame, battery 88%", images=S["photos"],
                    verification_level="authenticity_verified", attributes={"storage": "128GB"})
        r = requests.post(f"{API}/supplier/products", headers=hdr(st), json=body)
        assert r.status_code == 200, r.text
        pid = r.json()["id"]
        created["products"].append(pid)
        S["used"] = pid
        mine = next(p for p in requests.get(f"{API}/supplier/products", headers=hdr(st)).json() if p["id"] == pid)
        assert mine["verification_level"] == "supplier_declared"
        assert mine["condition"] == "used" and mine["grade"] == "A+" and mine["brand"] == "TESTBRANDZ"
        assert mine["condition_notes"].startswith("Light scratches") and mine["warranty"] == "3 months"

    def test_create_new_ok(self, tokens, created):
        r = requests.post(f"{API}/supplier/products", headers=hdr(tokens["supplier"]["token"]),
                          json=base(title="TEST_ Q New Sealed", condition="new", grade="new_sealed"))
        assert r.status_code == 200, r.text
        created["products"].append(r.json()["id"])
        S["new"] = r.json()["id"]

    def test_create_refurb_ok(self, tokens, created):
        r = requests.post(f"{API}/supplier/products", headers=hdr(tokens["supplier"]["token"]),
                          json=base(title="TEST_ Q Refurb", condition="refurbished", grade="certified_refurbished",
                                    condition_notes="Replaced battery and screen, fully tested", images=S["photos"]))
        assert r.status_code == 200, r.text
        created["products"].append(r.json()["id"])
        S["refurb"] = r.json()["id"]


# Admin moderation with verification level + reject reason + audit
class TestModeration:
    def test_invalid_level_422(self, tokens):
        r = requests.put(f"{API}/admin/products/{S['used']}", headers=hdr(tokens["admin"]["token"]),
                         json={"status": "approved", "verification_level": "bogus"})
        assert r.status_code == 422

    def test_non_admin_403(self, tokens):
        r = requests.put(f"{API}/admin/products/{S['used']}", headers=hdr(tokens["supplier"]["token"]),
                         json={"status": "approved", "verification_level": "r2mile_inspected"})
        assert r.status_code in (401, 403)

    def test_approve_with_level(self, tokens):
        at = tokens["admin"]["token"]
        r = requests.put(f"{API}/admin/products/{S['used']}", headers=hdr(at),
                         json={"status": "approved", "verification_level": "r2mile_inspected"})
        assert r.status_code == 200
        p = requests.get(f"{API}/products/{S['used']}").json()
        assert p["verification_level"] == "r2mile_inspected" and p["status"] == "approved"
        assert mdb.audit.find_one({"action": f"product:{S['used']}", "changes.verification_level": "r2mile_inspected"})
        for k in ("new", "refurb"):
            assert requests.put(f"{API}/admin/products/{S[k]}", headers=hdr(at), json={"status": "approved"}).status_code == 200

    def test_reject_with_reason(self, tokens, created):
        st, at = tokens["supplier"]["token"], tokens["admin"]["token"]
        r = requests.post(f"{API}/supplier/products", headers=hdr(st), json=base(title="TEST_ Q Reject"))
        pid = r.json()["id"]
        created["products"].append(pid)
        rj = requests.put(f"{API}/admin/products/{pid}", headers=hdr(at), json={"status": "rejected", "note": "TEST_ blurry photos"})
        assert rj.status_code == 200
        mine = next(p for p in requests.get(f"{API}/supplier/products", headers=hdr(st)).json() if p["id"] == pid)
        assert mine["status"] == "rejected" and mine["moderation_note"] == "TEST_ blurry photos"
        assert requests.get(f"{API}/products/{pid}").status_code == 404
        assert mdb.audit.find_one({"action": f"product:{pid}", "changes.status": "rejected"})


# Catalog filters
class TestCatalogFilters:
    def test_condition_grade_verified(self):
        r = requests.get(f"{API}/products", params={"condition": "used", "grade": "A+", "verified": "1"}).json()
        ids = [p["id"] for p in r]
        assert S["used"] in ids
        assert all(p["condition"] == "used" and p["grade"] == "A+" and p["verification_level"] != "supplier_declared" for p in r)

    def test_raw_encoded_url(self):
        r = requests.get(f"{API}/products?condition=used&grade=A%2B&verified=1").json()
        assert S["used"] in [p["id"] for p in r]

    def test_verified_excludes_declared(self):
        ids = [p["id"] for p in requests.get(f"{API}/products", params={"verified": "1"}).json()]
        assert S["used"] in ids and S["new"] not in ids and S["refurb"] not in ids

    def test_refurb_filter(self):
        r = requests.get(f"{API}/products", params={"condition": "refurbished"}).json()
        assert S["refurb"] in [p["id"] for p in r] and all(p["condition"] == "refurbished" for p in r)

    def test_search_brand_model(self):
        assert S["used"] in [p["id"] for p in requests.get(f"{API}/products", params={"q": "testbrandz"}).json()]
        assert S["used"] in [p["id"] for p in requests.get(f"{API}/products", params={"q": "TESTMODELQ9"}).json()]


# Editing preserves shipping option ids; supplier edit resets verification level
class TestEdit:
    def test_edit_keeps_ship_ids(self, tokens):
        st, at = tokens["supplier"]["token"], tokens["admin"]["token"]
        before = requests.get(f"{API}/products/{S['new']}").json()["shipping_options"]
        body = base(title="TEST_ Q New Sealed v2", condition="new", grade="new_sealed")
        body["shipping_options"][1]["cost_per_kg"] = 7
        r = requests.put(f"{API}/supplier/products/{S['new']}", headers=hdr(st), json=body)
        assert r.status_code == 200, r.text
        requests.put(f"{API}/admin/products/{S['new']}", headers=hdr(at), json={"status": "approved"})
        after = requests.get(f"{API}/products/{S['new']}").json()["shipping_options"]
        assert [o["id"] for o in after] == [o["id"] for o in before]
        lc = requests.post(f"{API}/landed-cost", json={"product_id": S["new"], "qty": 10, "country": "CM",
                                                       "shipping_option_id": before[0]["id"], "currency": "XAF"})
        assert lc.status_code == 200, lc.text

    def test_supplier_edit_resets_level(self, tokens):
        st = tokens["supplier"]["token"]
        body = base(title="TEST_ Q Used Galaxy", condition="used", grade="A+", brand="TESTBRANDZ", model="TESTMODELQ9",
                    condition_notes="Light scratches on the frame, battery 88%", images=S["photos"])
        r = requests.put(f"{API}/supplier/products/{S['used']}", headers=hdr(st), json=body)
        assert r.status_code == 200
        mine = next(p for p in requests.get(f"{API}/supplier/products", headers=hdr(st)).json() if p["id"] == S["used"])
        print("after edit level:", mine["verification_level"], mine["status"])
        assert mine["verification_level"] == "supplier_declared"


# Onboarding terms + CI phone
class TestOnboarding:
    def _ob(self, tok, **kw):
        b = {"account_type": "buyer", "company": "TEST_ Abidjan Co", "country": "CI", "phone": "0701234567"}
        b.update(kw)
        return requests.post(f"{API}/onboarding", headers=hdr(tok), json=b)

    def test_terms_required(self, extra_users):
        u = extra_users("terms")
        S["ob_user"] = u
        requests.get(f"{API}/me", headers=hdr(u["token"]))
        assert self._ob(u["token"]).status_code == 400
        assert self._ob(u["token"], accept_terms=False).status_code == 400

    def test_ci_phone_11_digits_rejected(self):
        r = self._ob(S["ob_user"]["token"], phone="+225 07012345671", accept_terms=True)
        assert r.status_code == 400, r.text

    def test_ci_phone_ok_and_terms_stored(self):
        tok = S["ob_user"]["token"]
        r = self._ob(tok, accept_terms=True)
        assert r.status_code == 200, r.text
        me = requests.get(f"{API}/me", headers=hdr(tok)).json()
        assert me["phone"] == "+2250701234567" and me["onboarded"] is True
        u = mdb.users.find_one({"user_id": S["ob_user"]["user_id"]})
        assert u.get("terms_accepted_at")


def test_99_restore(created):
    if S.get("orig"):
        mdb.suppliers.update_one({"id": SUP_ID}, {"$set": S["orig"]})
    ids = created.get("files", [])
    if ids:
        mdb.files.update_many({"id": {"$in": ids}}, {"$set": {"is_deleted": True}})
    pids = created.get("products", [])
    if pids:
        mdb.audit.delete_many({"action": {"$in": [f"product:{p}" for p in pids]}})
