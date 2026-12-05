"""Cleanup of iteration_2 UI-test data (by id) + restore test supplier/buyer state."""
import sys
sys.path.insert(0, "/app/tests")
import clerk_tokens as ct

db = ct.db
oids = ["ord_6eccd0e389b4", "ord_bc23341d79de"]
for c in ("payments", "ledger", "refunds", "settlements", "disputes"):
    db[c].delete_many({"order_id": {"$in": oids}})
db.messages.delete_many({"thread": {"$in": [f"order:{o}" for o in oids]}})
db.orders.delete_many({"id": {"$in": oids}})
db.bank_receipts.delete_many({"id": "rc_13ccf275e5e3"})
db.products.delete_many({"id": "prd_9f5dbb06173d"})
db.files.update_many({"id": {"$in": ["f_2c4ed21c0cec", "f_ea6d1ef89c7b", "f_ae6b22c2bb44", "f_8df2d805326c", "f_105d9d16abfe"]}},
                     {"$set": {"is_deleted": True}})
db.suppliers.update_one({"id": "sup_e58d6fbbb05c"}, {"$set": {"marketplace_verification": "not_submitted", "order_acceptance": False},
                                                     "$unset": {"verification_submission": ""}})
db.users.update_one({"email": "test_buyer_cm+clerk_test@example.com"}, {"$set": {
    "business_verification": "pending", "registration_number": "RC123",
    "verification_docs": [{"id": "f_77891aa9da9f", "content_type": "image/jpeg", "name": "reg.jpg"}]}})
print(db.suppliers.find_one({"id": "sup_e58d6fbbb05c"}, {"_id": 0, "marketplace_verification": 1, "order_acceptance": 1}),
      db.orders.count_documents({"id": {"$in": oids}}), db.products.count_documents({"id": "prd_9f5dbb06173d"}))
