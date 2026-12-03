"""Print JSON of Clerk sign-in tickets (for UI sign-in via /sign-in?__clerk_ticket=...) for the 3 test users."""
import json
import clerk_tokens as ct

if __name__ == "__main__":
    out = {}
    for name, email in [("buyer", "test_buyer_cm+clerk_test@example.com"), ("supplier", "test_supplier_cn+clerk_test@example.com"),
                        ("admin", "test_admin+clerk_test@example.com")]:
        uid = ct.user(email)
        out[name] = ct.bapi("/sign_in_tokens", {"user_id": uid, "expires_in_seconds": 3600})["token"]
    print(json.dumps(out))
