import os, json, urllib.request, urllib.parse, time
import requests
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")
SK = os.environ["CLERK_SECRET_KEY"]
API = "http://localhost:8001/api"
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]


def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body else None, method=method,
                                 headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))


def user(email):
    found = bapi("/users?email_address=" + urllib.parse.quote(email), method="GET")
    u = found[0] if found else bapi("/users", {"email_address": [email], "password": "Test-pass-12345!", "skip_password_checks": True})
    return u["id"]


def token(uid):
    s = bapi("/sessions", {"user_id": uid})
    return bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 3600})["jwt"]


if __name__ == "__main__":
    out = {}
    for name, email in [("buyer", "test_buyer_cm+clerk_test@example.com"), ("supplier", "test_supplier_cn+clerk_test@example.com"),
                        ("admin", "test_admin+clerk_test@example.com")]:
        uid = user(email)
        out[name] = {"email": email, "user_id": uid, "token": token(uid)}
    print(json.dumps(out))
