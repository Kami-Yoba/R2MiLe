"""Setup for UI test: approve product, buyer orders it, bank transfer paid via admin receipt. Prints order id."""
import os, sys, json, uuid
import requests
from dotenv import load_dotenv
sys.path.insert(0, "/app/tests")
import clerk_tokens as ct

load_dotenv("/app/frontend/.env")
API = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") + "/api"
pid = sys.argv[1]
H = lambda t: {"Authorization": f"Bearer {t}"}
at = ct.token(ct.user("test_admin+clerk_test@example.com"))
bt = ct.token(ct.user("test_buyer_cm+clerk_test@example.com"))
assert requests.put(f"{API}/admin/products/{pid}", headers=H(at), json={"status": "approved"}).status_code == 200
p = requests.get(f"{API}/products/{pid}").json()
o = requests.post(f"{API}/orders", headers=H(bt), json={"product_id": pid, "qty": 100, "shipping_option_id": p["shipping_options"][0]["id"],
                  "country": "CM", "port": "Port of Douala", "address": "TEST_addr"}).json()
pay = requests.post(f"{API}/orders/{o['id']}/pay", headers=H(bt), json={"method_id": "bank_transfer", "currency": "EUR",
                    "origin_url": "https://example.com"}).json()
rc = requests.post(f"{API}/admin/bank-receipts", headers=H(at), json={"bank_txn_id": f"TEST_{uuid.uuid4().hex[:8]}", "amount": pay["amount"],
                   "currency": "EUR", "reference_text": pay["reference"], "value_date": "2026-12-03"}).json()
print(json.dumps({"order": o["id"], "receipt": rc.get("id"), "result": rc.get("result"), "images": p["images"]}))
