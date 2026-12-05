"""File upload (Emergent object storage) tests: POST /api/files, public/private serving, verification docs,
product photos, inspection reports on orders. Run serially: pytest -n 0 /app/backend/tests/test_file_uploads.py"""
import base64
import uuid

import requests

from conftest import API, hdr, mdb, add_contact

S = {}
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


def up(tok, purpose, name="TEST_doc.pdf", data=PDF, ctype="application/pdf", order_id=""):
    d = {"purpose": purpose}
    if order_id:
        d["order_id"] = order_id
    return requests.post(f"{API}/files", headers=hdr(tok), files={"file": (name, data, ctype)}, data=d, timeout=120)


def track(r, created):
    if r.status_code == 200:
        created.setdefault("files", []).append(r.json()["id"])
    return r


# Upload validation: purpose / role / type / size
class TestUploadValidation:
    def test_no_auth_401(self):
        r = requests.post(f"{API}/files", files={"file": ("a.pdf", PDF, "application/pdf")}, data={"purpose": "business_doc"})
        assert r.status_code == 401

    def test_unknown_purpose_400(self, tokens):
        assert up(tokens["buyer"]["token"], "bogus").status_code == 400

    def test_buyer_supplier_only_purposes_403(self, tokens):
        bt = tokens["buyer"]["token"]
        assert up(bt, "product_photo", "TEST_p.png", PNG, "image/png").status_code == 403
        assert up(bt, "supplier_licence").status_code == 403
        assert up(bt, "inspection_report").status_code == 403

    def test_bad_types_400(self, tokens):
        bt, st = tokens["buyer"]["token"], tokens["supplier"]["token"]
        assert up(bt, "business_doc", "TEST.txt", b"hello", "text/plain").status_code == 400
        assert up(st, "product_photo", "TEST.pdf", PDF, "application/pdf").status_code == 400

    def test_too_large_400(self, tokens):
        r = up(tokens["buyer"]["token"], "business_doc", "TEST_big.pdf", b"%PDF" + b"0" * (10 * 1024 * 1024 + 10))
        assert r.status_code == 400, r.text

    def test_empty_400(self, tokens):
        assert up(tokens["buyer"]["token"], "business_doc", "TEST_empty.pdf", b"").status_code == 400


# Private/public serving ACLs
class TestServingAcl:
    def test_business_doc_acl(self, tokens, extra_users, created):
        bt, st, at = (tokens[k]["token"] for k in ("buyer", "supplier", "admin"))
        r = track(up(bt, "business_doc", "TEST_reg.pdf"), created)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["url"] == f"/api/files/{d['id']}" and d["content_type"] == "application/pdf" and d["size"] == len(PDF)
        S["buyer_doc"] = d["id"]
        assert requests.get(f"{API}/files/{d['id']}").status_code == 404  # private not public
        assert requests.get(f"{API}/files/{d['id']}/private").status_code == 401
        own = requests.get(f"{API}/files/{d['id']}/private", headers=hdr(bt))
        assert own.status_code == 200 and own.content == PDF and own.headers["content-type"].startswith("application/pdf")
        assert requests.get(f"{API}/files/{d['id']}/private", headers=hdr(at)).status_code == 200
        assert requests.get(f"{API}/files/{d['id']}/private", headers=hdr(st)).status_code == 404
        other = extra_users("filebuyer")
        S["other"] = other
        assert requests.get(f"{API}/files/{d['id']}/private", headers=hdr(other["token"])).status_code == 404
        assert requests.get(f"{API}/files/f_doesnotexist/private", headers=hdr(bt)).status_code == 404


# Buyer business verification with uploaded docs
class TestBuyerVerification:
    def test_submit(self, tokens, created):
        bt, st, at = (tokens[k]["token"] for k in ("buyer", "supplier", "admin"))
        uid = tokens["buyer"]["user_id"]
        S["buyer_orig"] = mdb.users.find_one({"user_id": uid}, {"_id": 0, "business_verification": 1, "registration_number": 1,
                                                               "tax_id": 1, "verification_docs": 1, "verification_note": 1,
                                                               "verification_submitted_at": 1})
        url = f"{API}/me/business-verification"
        assert requests.post(url, headers=hdr(bt), json={"registration_number": "TEST_RC1", "documents": []}).status_code == 400
        foreign = track(up(st, "business_doc", "TEST_sup.pdf"), created).json()["id"]
        assert requests.post(url, headers=hdr(bt), json={"registration_number": "TEST_RC1", "documents": [foreign]}).status_code == 400
        assert requests.post(url, headers=hdr(bt), json={"registration_number": "TEST_RC1", "documents": ["f_nope"]}).status_code == 400
        ok = requests.post(url, headers=hdr(bt), json={"registration_number": "TEST_RC1", "documents": [S["buyer_doc"]]})
        assert ok.status_code == 200, ok.text
        users = requests.get(f"{API}/admin/users", headers=hdr(at)).json()["users"]
        me = next(u for u in users if u["user_id"] == uid)
        assert me["business_verification"] == "pending"
        assert [d["id"] for d in me["verification_docs"]] == [S["buyer_doc"]]

    def test_restore_buyer(self, tokens):
        o = S.get("buyer_orig") or {}
        uid = tokens["buyer"]["user_id"]
        unset = {k: "" for k in ("registration_number", "tax_id", "verification_docs", "verification_note",
                                 "verification_submitted_at") if k not in o}
        upd = {"$set": o} if o else {}
        if unset:
            upd["$unset"] = unset
        if upd:
            mdb.users.update_one({"user_id": uid}, upd)


# Supplier licence verification, product photo uploads
class TestSupplierFlow:
    def test_01_supplier_verification(self, tokens, created):
        st, at = tokens["supplier"]["token"], tokens["admin"]["token"]
        sup = requests.get(f"{API}/supplier/me", headers=hdr(st)).json()
        S["sup"] = sup
        S["sup_orig"] = {k: sup.get(k) for k in ("marketplace_verification", "order_acceptance", "verification_submission")}
        if sup["marketplace_verification"] == "verified":
            mdb.suppliers.update_one({"id": sup["id"]}, {"$set": {"marketplace_verification": "pending"}})
        url = f"{API}/supplier/verification"
        assert requests.post(url, headers=hdr(st), json={"business_license": "TEST_BL", "documents": []}).status_code == 400
        assert requests.post(url, headers=hdr(st), json={"business_license": "TEST_BL",
                                                         "documents": [S["buyer_doc"]]}).status_code == 400
        lic = track(up(st, "supplier_licence", "TEST_licence.pdf"), created)
        assert lic.status_code == 200, lic.text
        S["lic"] = lic.json()["id"]
        r = requests.post(url, headers=hdr(st), json={"business_license": "TEST_BL", "documents": [S["lic"]]})
        assert r.status_code == 200, r.text
        sups = requests.get(f"{API}/admin/suppliers", headers=hdr(at)).json()
        me = next(s for s in sups if s["id"] == sup["id"])
        assert me["marketplace_verification"] == "pending"
        assert me["verification_submission"]["documents"][0]["id"] == S["lic"]
        assert requests.get(f"{API}/files/{S['lic']}/private", headers=hdr(at)).status_code == 200
        assert requests.get(f"{API}/files/{S['lic']}/private", headers=hdr(tokens["buyer"]["token"])).status_code == 404
        v = requests.put(f"{API}/admin/suppliers/{sup['id']}", headers=hdr(at),
                         json={"marketplace_verification": "verified", "order_acceptance": True})
        assert v.status_code == 200, v.text

    @staticmethod
    def _product(images):
        return {"title": "TEST_ Upload Photo Lamp", "category": "Electronics", "description": "TEST product with uploaded photo",
                "currency": "USD", "moq": 10, "tiers": [{"min_qty": 10, "unit_price": 50}], "lead_time_days": 10,
                "unit_weight_kg": 1, "unit_volume_cbm": 0.01, "images": images,
                "shipping_options": [{"mode": "sea", "origin": "Port of Shenzhen", "incoterm": "CIF", "transit_min": 30,
                                      "transit_max": 40, "cost_per_kg": 1, "min_charge": 100,
                                      "destinations": ["CM", "NG", "GH", "ZA", "CI", "KE"]}]}

    def test_02_product_photos(self, tokens, created):
        st, at = tokens["supplier"]["token"], tokens["admin"]["token"]
        bad = requests.post(f"{API}/supplier/products", headers=hdr(st), json=self._product(["https://example.com/x.jpg"]))
        assert bad.status_code == 400, bad.text
        wrong = requests.post(f"{API}/supplier/products", headers=hdr(st), json=self._product([f"/api/files/{S['lic']}"]))
        assert wrong.status_code == 400, wrong.text
        ph = track(up(st, "product_photo", "TEST_photo.png", PNG, "image/png"), created)
        assert ph.status_code == 200, ph.text
        url = ph.json()["url"]
        pub = requests.get(f"{API}/files/{ph.json()['id']}")
        assert pub.status_code == 200 and pub.content == PNG and pub.headers["content-type"] == "image/png"
        p = requests.post(f"{API}/supplier/products", headers=hdr(st), json=self._product([url]))
        assert p.status_code == 200, p.text
        pid = p.json()["id"]
        created["products"].append(pid)
        assert requests.put(f"{API}/admin/products/{pid}", headers=hdr(at), json={"status": "approved"}).status_code == 200
        prod = requests.get(f"{API}/products/{pid}").json()
        assert prod["images"] == [url]
        S["pid"], S["ship"], S["photo_url"] = pid, prod["shipping_options"][0]["id"], url
        # update keeping existing photo is allowed, external still rejected
        u = requests.put(f"{API}/supplier/products/{pid}", headers=hdr(st), json=self._product([url]))
        assert u.status_code == 200, u.text
        requests.put(f"{API}/admin/products/{pid}", headers=hdr(at), json={"status": "approved"})
        u2 = requests.put(f"{API}/supplier/products/{pid}", headers=hdr(st), json=self._product([url, "http://evil/x.png"]))
        assert u2.status_code == 400
        requests.put(f"{API}/admin/products/{pid}", headers=hdr(at), json={"status": "approved"})
        # NOTE: product update regenerates shipping option ids -> refetch
        S["ship"] = requests.get(f"{API}/products/{pid}").json()["shipping_options"][0]["id"]

    def test_03_inspection_report_on_paid_order(self, tokens, created):
        bt, st, at = (tokens[k]["token"] for k in ("buyer", "supplier", "admin"))
        r = requests.post(f"{API}/orders", headers=hdr(bt), json={"product_id": S["pid"], "qty": 10, "shipping_option_id": S["ship"],
                          "country": "CM", "port": "Port of Douala", "address": "TEST_addr"})
        assert r.status_code == 200, r.text
        oid = r.json()["id"]
        created["orders"].append(oid)
        add_contact(bt, oid)
        pay = requests.post(f"{API}/orders/{oid}/pay", headers=hdr(bt), json={"method_id": "bank_transfer", "currency": "EUR",
                                                                                "origin_url": "https://example.com"}).json()
        rc = requests.post(f"{API}/admin/bank-receipts", headers=hdr(at), json={
            "bank_txn_id": f"TEST_{uuid.uuid4().hex[:8]}", "amount": pay["amount"], "currency": "EUR",
            "reference_text": pay["reference"], "value_date": "2026-12-03"})
        created["receipts"].append(rc.json()["id"])
        assert rc.json()["result"] == "verified", rc.text
        # other user cannot upload linked to this order
        other = S["other"]
        assert up(other["token"], "business_doc", order_id=oid).status_code == 404
        rep = track(up(st, "inspection_report", "TEST_inspection.pdf", order_id=oid), created)
        assert rep.status_code == 200, rep.text
        fid = rep.json()["id"]
        # foreign file id rejected
        bad = requests.post(f"{API}/supplier/orders/{oid}/fulfilment", headers=hdr(st),
                            json={"status": "in_production", "document_file_id": S["buyer_doc"]})
        assert bad.status_code == 400, bad.text
        f = requests.post(f"{API}/supplier/orders/{oid}/fulfilment", headers=hdr(st),
                          json={"status": "in_production", "note": "TEST", "document_file_id": fid,
                                "document_type": "inspection_report"})
        assert f.status_code == 200, f.text
        o = requests.get(f"{API}/orders/{oid}", headers=hdr(bt)).json()
        docs = o.get("documents") or []
        assert any(d["file_id"] == fid for d in docs), docs
        assert requests.get(f"{API}/files/{fid}/private", headers=hdr(bt)).status_code == 200
        assert requests.get(f"{API}/files/{fid}/private", headers=hdr(st)).status_code == 200
        assert requests.get(f"{API}/files/{fid}/private", headers=hdr(other["token"])).status_code == 404
        assert requests.get(f"{API}/files/{fid}").status_code == 404
        S["oid"] = oid

    def test_99_restore(self, tokens):
        o = S.get("sup_orig")
        if o:
            if o.get("verification_submission") is None:
                o = {k: v for k, v in o.items() if k != "verification_submission"}
                mdb.suppliers.update_one({"id": S["sup"]["id"]}, {"$set": o, "$unset": {"verification_submission": ""}})
            else:
                mdb.suppliers.update_one({"id": S["sup"]["id"]}, {"$set": o})


def test_zz_cleanup_files(created):
    ids = created.get("files", [])
    if ids:
        mdb.files.update_many({"id": {"$in": ids}}, {"$set": {"is_deleted": True}})
