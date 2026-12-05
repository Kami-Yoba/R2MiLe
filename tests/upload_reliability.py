"""Measure object-storage upload reliability via POST /api/files (business_doc, buyer). Marks created files deleted."""
import os, sys, time, json
import requests
from dotenv import load_dotenv
sys.path.insert(0, "/app/tests")
import clerk_tokens as ct

load_dotenv("/app/frontend/.env")
API = os.environ["REACT_APP_BACKEND_URL"].rstrip("/") + "/api"
tok = ct.token(ct.user("test_buyer_cm+clerk_test@example.com"))
n = int(sys.argv[1]) if len(sys.argv) > 1 else 8
res, ids = [], []
for i in range(n):
    t = time.time()
    try:
        r = requests.post(f"{API}/files", headers={"Authorization": f"Bearer {tok}"},
                          files={"file": (f"TEST_rel{i}.pdf", b"%PDF-1.4\n%%EOF", "application/pdf")}, data={"purpose": "business_doc"}, timeout=150)
        code = r.status_code
        if code == 200:
            ids.append(r.json()["id"])
    except Exception as e:
        code = str(e)[:40]
    res.append((code, round(time.time() - t, 1)))
print(json.dumps(res))
if ids:
    ct.db.files.update_many({"id": {"$in": ids}}, {"$set": {"is_deleted": True}})
