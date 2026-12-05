import os
import sys
import uuid
import json
import urllib.request

import pytest
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")
load_dotenv("/app/frontend/.env")
sys.path.insert(0, "/app/tests")
import clerk_tokens as ct  # noqa: E402

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
mdb = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


def hdr(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="session")
def tokens():
    out = {}
    for name, email in [("buyer", "test_buyer_cm+clerk_test@example.com"),
                        ("supplier", "test_supplier_cn+clerk_test@example.com"),
                        ("admin", "test_admin+clerk_test@example.com")]:
        uid = ct.user(email)
        out[name] = {"user_id": uid, "token": ct.token(uid)}
    yield out
    # add_contact() stores last_contact on the shared test buyer; remove it so the account is left unchanged
    mdb.users.update_one({"user_id": out["buyer"]["user_id"]}, {"$unset": {"last_contact": ""}})


@pytest.fixture(scope="session")
def extra_users():
    """Clerk users created by the tests; deleted from Clerk + db at session end (by id)."""
    created = []

    def make(tag):
        email = f"test_{tag}_{uuid.uuid4().hex[:6]}+clerk_test@example.com"
        uid = ct.user(email)
        created.append(uid)
        return {"user_id": uid, "token": ct.token(uid), "email": email}

    yield make
    for uid in created:
        mdb.users.delete_one({"user_id": uid})
        try:
            ct.bapi(f"/users/{uid}", method="DELETE")
        except Exception:
            pass


@pytest.fixture(scope="session")
def created():
    """Track ids of records created by tests for cleanup (by id only)."""
    reg = {"orders": [], "products": [], "rfqs": [], "receipts": []}
    yield reg
    oids = reg["orders"]
    if oids:
        mdb.payments.delete_many({"order_id": {"$in": oids}})
        mdb.ledger.delete_many({"order_id": {"$in": oids}})
        mdb.refunds.delete_many({"order_id": {"$in": oids}})
        mdb.settlements.delete_many({"order_id": {"$in": oids}})
        mdb.disputes.delete_many({"order_id": {"$in": oids}})
        mdb.messages.delete_many({"thread": {"$in": [f"order:{o}" for o in oids]}})
        mdb.orders.delete_many({"id": {"$in": oids}})
    if reg["products"]:
        mdb.products.delete_many({"id": {"$in": reg["products"]}})
    if reg["rfqs"]:
        mdb.quotes.delete_many({"rfq_id": {"$in": reg["rfqs"]}})
        mdb.messages.delete_many({"thread": {"$in": [f"rfq:{r}" for r in reg["rfqs"]]}})
        mdb.rfqs.delete_many({"id": {"$in": reg["rfqs"]}})
    if reg["receipts"]:
        mdb.bank_receipts.delete_many({"id": {"$in": reg["receipts"]}})


# Checkout contact (required before /pay since iteration 4)
CONTACT_CM = {"name": "TEST_Contact Buyer", "phone": "+237 677123456", "email": "test_contact+clerk_test@example.com",
              "company": "TEST_Co", "state": "Littoral", "city": "Douala", "address": "TEST_ 12 Rue de la Joie",
              "postal_code": "", "notes": "TEST_note"}


def add_contact(tok, oid, **kw):
    r = requests.put(f"{API}/orders/{oid}/contact", headers=hdr(tok), json={**CONTACT_CM, **kw})
    assert r.status_code == 200, r.text
    return r
