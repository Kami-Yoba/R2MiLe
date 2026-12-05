"""Create fresh Clerk test users + sign-in tickets for UI onboarding tests.
Usage: python3 ui_signup_setup.py new buyer|supplier   -> prints {"user_id","email","ticket"}
       python3 ui_signup_setup.py cleanup <user_id>...  -> deletes users/suppliers by id (db + Clerk)
       python3 ui_signup_setup.py ticket <user_id>"""
import json
import sys
import uuid

import clerk_tokens as ct

if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "new":
        email = f"test_ui_{sys.argv[2]}_{uuid.uuid4().hex[:6]}+clerk_test@example.com"
        uid = ct.user(email)
        print(json.dumps({"user_id": uid, "email": email,
                          "ticket": ct.bapi("/sign_in_tokens", {"user_id": uid, "expires_in_seconds": 3600})["token"]}))
    elif cmd == "ticket":
        print(ct.bapi("/sign_in_tokens", {"user_id": sys.argv[2], "expires_in_seconds": 3600})["token"])
    elif cmd == "cleanup":
        for uid in sys.argv[2:]:
            ct.db.suppliers.delete_many({"user_id": uid})
            ct.db.users.delete_many({"user_id": uid})
            try:
                ct.bapi(f"/users/{uid}", method="DELETE")
            except Exception as e:
                print("clerk delete failed", uid, e)
        print("cleaned", sys.argv[2:])
