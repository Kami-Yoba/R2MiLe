"""UI setup for quality-panel test: verifies test supplier temporarily, creates an approved used/A+ product with 2 photos.
Usage: python3 ui_quality_setup.py            -> prints {"pid":..., "files":[...], "orig":{...}}
       python3 ui_quality_setup.py cleanup '<json>'  -> deletes product, flags files deleted, restores supplier"""
import base64, json, os, sys
import requests
from dotenv import load_dotenv
sys.path.insert(0, "/app/tests")
import clerk_tokens as ct

load_dotenv("/app/frontend/.env")
API = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") + "/api"
SUP = "sup_e58d6fbbb05c"
H = lambda t: {"Authorization": f"Bearer {t}"}
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")

if len(sys.argv) > 2 and sys.argv[1] == "cleanup":
    d = json.loads(sys.argv[2])
    ct.db.products.delete_many({"id": {"$in": d["pids"]}})
    ct.db.audit.delete_many({"action": {"$in": [f"product:{p}" for p in d["pids"]]}})
    ct.db.files.update_many({"id": {"$in": d["files"]}}, {"$set": {"is_deleted": True}})
    ct.db.suppliers.update_one({"id": SUP}, {"$set": d["orig"]})
    print("cleaned")
    sys.exit()

orig = ct.db.suppliers.find_one({"id": SUP}, {"_id": 0, "marketplace_verification": 1, "order_acceptance": 1})
ct.db.suppliers.update_one({"id": SUP}, {"$set": {"marketplace_verification": "verified", "order_acceptance": True}})
st = ct.token(ct.user("test_supplier_cn+clerk_test@example.com"))
at = ct.token(ct.user("test_admin+clerk_test@example.com"))
files = []
for i in range(2):
    r = requests.post(f"{API}/files", headers=H(st), files={"file": (f"TEST_g{i}.png", PNG, "image/png")}, data={"purpose": "product_photo"}, timeout=120)
    files.append(r.json())
body = {"title": "TEST_ UI Used Phone", "category": "Electronics", "description": "TEST used phone for quality panel",
        "currency": "USD", "moq": 10, "tiers": [{"min_qty": 10, "unit_price": 50}], "lead_time_days": 10, "unit_weight_kg": 1,
        "unit_volume_cbm": 0.01, "images": [f["url"] for f in files], "condition": "used", "grade": "A+", "brand": "TESTUIBRAND",
        "model": "UIM1", "warranty": "6 months", "condition_notes": "TEST_ small scratch on corner, battery 90%",
        "shipping_options": [{"mode": "sea", "origin": "Port of Shenzhen", "incoterm": "CIF", "transit_min": 30, "transit_max": 40,
                              "cost_per_kg": 1, "min_charge": 100, "destinations": ["CM", "NG", "GH", "ZA", "CI", "KE"]}]}
p = requests.post(f"{API}/supplier/products", headers=H(st), json=body).json()
requests.put(f"{API}/admin/products/{p['id']}", headers=H(at), json={"status": "approved", "verification_level": "r2mile_inspected"})
pend = requests.post(f"{API}/supplier/products", headers=H(st), json={**body, "title": "TEST_ UI Pending Review"}).json()
print(json.dumps({"pid": p["id"], "pending": pend["id"], "pids": [p["id"], pend["id"]], "files": [f["id"] for f in files], "orig": orig}))
