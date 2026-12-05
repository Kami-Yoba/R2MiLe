"""Iteration 4: geo API, easy buyer onboarding, complete supplier onboarding, checkout contact. Run: pytest -n 0"""
import requests
import pytest

from conftest import API, hdr, mdb, add_contact, CONTACT_CM

SUP_ID = "sup_e58d6fbbb05c"  # test_supplier_cn
S = {}


def order(tok, created):
    r = requests.post(f"{API}/orders", headers=hdr(tok), json={"product_id": "prd_tools", "qty": 200, "shipping_option_id": "sh_tools_0",
                      "country": "CM", "port": "Port of Douala", "address": ""})
    assert r.status_code == 200, r.text
    created["orders"].append(r.json()["id"])
    return r.json()["id"]


# Geo dataset API
class TestGeo:
    def test_countries(self):
        d = requests.get(f"{API}/geo/countries").json()
        assert len(d) == 250 and {"iso2", "name", "phone", "region"} <= set(d[0])

    def test_states_cities(self):
        st = [s["name"] for s in requests.get(f"{API}/geo/CM/states").json()]
        assert "Littoral" in st and len(st) == 10
        assert "Douala" in requests.get(f"{API}/geo/CM/cities", params={"state": "Littoral"}).json()
        assert requests.get(f"{API}/geo/cm/states").status_code == 200  # case-insensitive

    def test_unknown(self):
        assert requests.get(f"{API}/geo/XX/states").status_code == 404
        assert requests.get(f"{API}/geo/XX/cities", params={"state": "a"}).status_code == 404
        assert requests.get(f"{API}/geo/CM/cities", params={"state": "Nope"}).status_code == 404

    def test_config_supplier_types(self):
        c = requests.get(f"{API}/public/config").json()
        assert len(c["supplier_types"]) == 11 and "Vehicle dealer" in c["supplier_types"]
        assert "CN" in c["supplier_origins"] and "DE" in c["supplier_origins"]


# Easy buyer onboarding
class TestBuyerOnboarding:
    def test_minimal_individual(self, extra_users):
        u = extra_users("ob_min")
        r = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={"account_type": "buyer", "full_name": "TEST_ Ama Mensah",
                                                                              "country": "GH", "accept_terms": True})
        assert r.status_code == 200, r.text
        me = requests.get(f"{API}/me", headers=hdr(u["token"])).json()
        assert me["onboarded"] and me["role"] == "buyer" and me["buyer_kind"] == "individual"
        assert me["company"] == "TEST_ Ama Mensah" and me["phone"] == "" and me["currency"] == "GHS"
        assert requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={"account_type": "buyer", "full_name": "x y",
                             "country": "GH", "accept_terms": True}).status_code == 409

    def test_validation(self, extra_users):
        u = extra_users("ob_val")
        b = {"account_type": "buyer", "full_name": "TEST_ Biz Owner", "country": "CM", "accept_terms": True}
        r = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={**b, "buyer_kind": "business"})
        assert r.status_code == 400 and "business" in r.text.lower()
        assert requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={**b, "phone": "+237 12"}).status_code == 400
        assert requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={**b, "full_name": ""}).status_code == 400
        assert requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={**b, "country": "CN"}).status_code == 400
        r = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={**b, "buyer_kind": "business", "company": "TEST_ Biz Ltd",
                                                                               "phone": "+237 677123456"})
        assert r.status_code == 200, r.text
        me = requests.get(f"{API}/me", headers=hdr(u["token"])).json()
        assert me["company"] == "TEST_ Biz Ltd" and me["buyer_kind"] == "business" and me["phone"] == "+237677123456"

    def test_legacy_payload(self, extra_users):
        u = extra_users("ob_legacy")
        r = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={"account_type": "buyer", "company": "TEST_ Legacy Co",
                          "country": "KE", "phone": "+254712345678", "accept_terms": True})
        assert r.status_code == 200, r.text
        me = requests.get(f"{API}/me", headers=hdr(u["token"])).json()
        assert me["buyer_kind"] == "business" and me["company"] == "TEST_ Legacy Co"


SUP = {"account_type": "supplier", "supplier_type": "Vehicle dealer", "company": "TEST_ Shenzhen Motors Ltd", "trade_name": "TEST_SM",
       "registration_number": "TEST_91440300", "tax_id": "TEST_TAX", "year_established": 2010, "employees": "51-200",
       "website": "https://example.com", "full_name": "TEST_ Li Wei", "contact_position": "Sales manager",
       "contact_email": "test_liwei+clerk_test@example.com", "phone": "+86 13800138000", "whatsapp": "+86 13800138000",
       "country": "CN", "state": "Guangdong", "city": "Baiyun", "address": "TEST_ 88 Industrial Rd", "postal_code": "518000",
       "main_categories": ["Electronics"], "description": "TEST_ desc", "accept_terms": True}


# Complete supplier onboarding
class TestSupplierOnboarding:
    @pytest.mark.parametrize("patch,needle", [
        ({"company": ""}, "company"), ({"contact_email": ""}, "contact_email"), ({"address": ""}, "address"),
        ({"main_categories": []}, "main_categories"), ({"contact_email": "bad@mail"}, "email"),
        ({"city": "Paris"}, "city"), ({"state": "Nowhere"}, "state"), ({"supplier_type": "Pirate"}, "category"),
        ({"country": "US"}, "origin"), ({"phone": "+86 12"}, "phone"), ({"accept_terms": False}, "terms")])
    def test_rejects(self, patch, needle, extra_users):
        if "sup_u" not in S:
            S["sup_u"] = extra_users("ob_sup")
        r = requests.post(f"{API}/onboarding", headers=hdr(S["sup_u"]["token"]), json={**SUP, **patch})
        assert r.status_code == 400, r.text
        assert needle in r.json()["detail"].lower(), r.text

    def test_success_and_stored(self):
        u = S["sup_u"]
        r = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json=SUP)
        assert r.status_code == 200, r.text
        me = requests.get(f"{API}/me", headers=hdr(u["token"])).json()
        assert me["role"] == "supplier" and me["account_type"] == "supplier" and me["onboarded"]
        s = me["supplier"]
        try:
            assert s["type"] == "Vehicle dealer" and s["legal_name"] == SUP["company"] and s["trade_name"] == "TEST_SM"
            assert s["contact_name"] == "TEST_ Li Wei" and s["contact_position"] == "Sales manager"
            assert s["contact_email"] == SUP["contact_email"] and s["contact_phone"] == "+86 13800138000"
            assert s["whatsapp"] and s["website"] == "https://example.com"
            assert s["address"] == {"line": SUP["address"], "city": "Baiyun", "state": "Guangdong", "postal_code": "518000", "country": "CN"}
            assert s["region"] == "Baiyun, Guangdong" and s["code"].startswith("R2M-CN-")
            assert s["year_established"] == 2010 and s["employees"] == "51-200" and s["main_categories"] == ["Electronics"]
            assert s["registration_number"] == "TEST_91440300" and s["marketplace_verification"] == "not_submitted"
            assert s["order_acceptance"] is False
        finally:
            mdb.suppliers.delete_one({"user_id": u["user_id"]})

    def test_eu_supplier(self, extra_users):
        u = extra_users("ob_sup_de")
        st = requests.get(f"{API}/geo/DE/states").json()[0]["name"]
        cities = requests.get(f"{API}/geo/DE/cities", params={"state": st}).json()
        r = requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={**SUP, "country": "DE", "state": st,
                          "city": cities[0] if cities else "TEST_city", "phone": "+49 30123456"})
        try:
            assert r.status_code == 200, r.text
            sup = mdb.suppliers.find_one({"user_id": u["user_id"]})
            assert sup["code"].startswith("R2M-EU-") and sup["origin_country"] == "DE"
        finally:
            mdb.suppliers.delete_one({"user_id": u["user_id"]})


# Checkout contact details
class TestCheckoutContact:
    def test_pay_without_contact_400(self, tokens, created):
        bt = tokens["buyer"]["token"]
        oid = order(bt, created)
        S["oid"] = oid
        r = requests.post(f"{API}/orders/{oid}/pay", headers=hdr(bt), json={"method_id": "bank_transfer", "currency": "XAF",
                                                                              "origin_url": "https://example.com"})
        assert r.status_code == 400 and "contact" in r.text.lower()

    @pytest.mark.parametrize("patch,code", [({"email": "nope@mail"}, 400), ({"phone": "12345"}, 422), ({"phone": "abcdefgh"}, 400),
                                            ({"state": "Guangdong"}, 400), ({"city": "Yaoundé"}, 400), ({"name": ""}, 422),
                                            ({"address": ""}, 422)])
    def test_contact_validation(self, patch, code, tokens):
        r = requests.put(f"{API}/orders/{S['oid']}/contact", headers=hdr(tokens["buyer"]["token"]), json={**CONTACT_CM, **patch})
        assert r.status_code == code, r.text

    def test_other_buyer_404(self, extra_users):
        u = extra_users("contact_other")
        requests.post(f"{API}/onboarding", headers=hdr(u["token"]), json={"account_type": "buyer", "full_name": "TEST_ Other",
                      "country": "CM", "accept_terms": True})
        assert requests.put(f"{API}/orders/{S['oid']}/contact", headers=hdr(u["token"]), json=CONTACT_CM).status_code == 404
        assert requests.get(f"{API}/orders/{S['oid']}", headers=hdr(u["token"])).status_code == 404

    def test_save_and_persist(self, tokens):
        bt = tokens["buyer"]["token"]
        add_contact(bt, S["oid"])
        o = requests.get(f"{API}/orders/{S['oid']}", headers=hdr(bt)).json()
        assert o["contact"]["email"] == CONTACT_CM["email"] and o["contact"]["phone"] == CONTACT_CM["phone"]
        assert o["destination"]["city"] == "Douala" and o["destination"]["state"] == "Littoral"
        assert o["destination"]["address"] == CONTACT_CM["address"]
        me = requests.get(f"{API}/me", headers=hdr(bt)).json()
        assert me.get("last_contact", {}).get("name") == CONTACT_CM["name"]
        # edit before payment allowed
        add_contact(bt, S["oid"], notes="TEST_edited")
        assert requests.get(f"{API}/orders/{S['oid']}", headers=hdr(bt)).json()["contact"]["notes"] == "TEST_edited"

    def test_supplier_view_hides_contact(self, tokens):
        S["orig_sup"] = mdb.orders.find_one({"id": S["oid"]})["supplier_id"]
        mdb.orders.update_one({"id": S["oid"]}, {"$set": {"supplier_id": SUP_ID}})  # our TEST order only
        o = requests.get(f"{API}/orders/{S['oid']}", headers=hdr(tokens["supplier"]["token"]))
        assert o.status_code == 200, o.text
        c = o.json()["contact"]
        assert "phone" not in c and "email" not in c and "notes" not in c and "company" not in c
        assert c["city"] == "Douala" and o.json()["viewer"] == "supplier" and "buyer_id" not in o.json()

    def test_pay_then_contact_locked(self, tokens):
        bt = tokens["buyer"]["token"]
        mdb.orders.update_one({"id": S["oid"]}, {"$set": {"supplier_id": S["orig_sup"]}})
        r = requests.post(f"{API}/orders/{S['oid']}/pay", headers=hdr(bt), json={"method_id": "bank_transfer", "currency": "XAF",
                                                                                   "origin_url": "https://example.com"})
        assert r.status_code == 200, r.text
        assert requests.put(f"{API}/orders/{S['oid']}/contact", headers=hdr(bt), json=CONTACT_CM).status_code == 409
