from core import db, now

CARD = lambda: {"id": "card", "type": "card", "label": "Visa / Mastercard", "provider": "stripe", "enabled": True,
                "min_usd": 1, "max_usd": None, "fee_pct": 0}
BANK = lambda: {"id": "bank_transfer", "type": "bank_transfer", "label": "Bank transfer", "provider": "bank_transfer",
                "enabled": True, "min_usd": 100, "max_usd": None, "fee_pct": 0}


def mm(mid, label, network, enabled=True):
    return {"id": mid, "type": "mobile_money", "label": label, "provider": "flutterwave", "network": network,
            "enabled": enabled, "min_usd": 1, "max_usd": None, "fee_pct": 0}


def other(mid, label, provider="paystack"):
    return {"id": mid, "type": "other", "label": label, "provider": provider, "enabled": False,
            "min_usd": 1, "max_usd": None, "fee_pct": 0}


MARKETS = [
    {"code": "CM", "name": "Cameroon", "currency": "XAF", "languages": ["fr", "en"], "dial": "+237", "phone_digits": 9,
     "ports": ["Port of Douala", "Port of Kribi", "Douala International Airport (DLA)"],
     "methods": [mm("mtn_momo", "MTN Mobile Money", "MTN"), mm("orange_money", "Orange Money", "ORANGEMONEY"), CARD(), BANK()]},
    {"code": "NG", "name": "Nigeria", "currency": "NGN", "languages": ["en"], "dial": "+234", "phone_digits": 10,
     "ports": ["Apapa Port, Lagos", "Tin Can Island Port, Lagos", "Murtala Muhammed Airport (LOS)"],
     "methods": [CARD(), BANK(), other("verve", "Verve card"), other("ussd", "USSD"), other("opay", "OPay", "flutterwave"),
                 other("bank_account", "Bank account payment")]},
    {"code": "GH", "name": "Ghana", "currency": "GHS", "languages": ["en"], "dial": "+233", "phone_digits": 9,
     "ports": ["Tema Port", "Takoradi Port", "Kotoka International Airport (ACC)"],
     "methods": [mm("mtn_momo", "MTN Mobile Money", "MTN"), mm("telecel_cash", "Telecel Cash", "VODAFONE"),
                 mm("at_money", "AT Money (AirtelTigo)", "TIGO"), CARD(), BANK()]},
    {"code": "ZA", "name": "South Africa", "currency": "ZAR", "languages": ["en"], "dial": "+27", "phone_digits": 9,
     "ports": ["Port of Durban", "Port of Cape Town", "O. R. Tambo Airport (JNB)"],
     "methods": [CARD(), BANK(), other("instant_eft", "Instant EFT"), other("capitec_pay", "Capitec Pay")]},
    {"code": "CI", "name": "Côte d'Ivoire", "currency": "XOF", "languages": ["fr"], "dial": "+225", "phone_digits": 10,
     "ports": ["Port of Abidjan", "Port of San-Pédro", "Félix-Houphouët-Boigny Airport (ABJ)"],
     "methods": [mm("orange_money", "Orange Money", "ORANGEMONEY"), mm("mtn_momo", "MTN Mobile Money", "MTN"),
                 mm("moov_money", "Moov Money", "MOOV"), mm("wave", "Wave", "WAVE"), CARD(), BANK()]},
    {"code": "KE", "name": "Kenya", "currency": "KES", "languages": ["en"], "dial": "+254", "phone_digits": 9,
     "ports": ["Port of Mombasa", "Jomo Kenyatta Airport (NBO)"],
     "methods": [mm("mpesa", "M-PESA", "MPESA"), other("airtel_money", "Airtel Money", "flutterwave"), CARD(), BANK(),
                 other("pesalink", "PesaLink")]},
]

SETTINGS = {
    "commission_default_pct": 5.0,
    "commission_rules": [],
    "thresholds": {"card_max_usd": 10000, "mobile_money_max_usd": 3000, "bank_recommended_from_usd": 10000,
                   "bank_only_from_usd": 50000},
    "insurance_pct": None,
    "fx_markup_pct": 0.0,
    "bank_tolerance_pct": 0.5,
    "mobile_money_timeout_min": 15,
    "auto_approve_products": False,
    "supplier_origins": ["CN", "DE", "FR", "IT", "ES", "NL", "PL", "PT", "BE", "AT", "SE", "FI"],
    "payable_currencies": ["local", "USD", "EUR"],
    "bank_accounts": [
        {"currency": "EUR", "account_name": "[R2MiLe legal entity name]", "bank_name": "[Bank name]",
         "iban": "[IBAN]", "swift": "[SWIFT/BIC]", "scheme": "SEPA / SWIFT"},
        {"currency": "USD", "account_name": "[R2MiLe legal entity name]", "bank_name": "[Bank name]",
         "iban": "[Account number]", "swift": "[SWIFT/BIC]", "scheme": "SWIFT"},
        {"currency": "local", "account_name": "[R2MiLe or provider collection account]", "bank_name": "[Local bank]",
         "iban": "[Account number]", "swift": "[Bank code]", "scheme": "Local transfer"},
    ],
}

PROVIDERS = [
    {"id": "stripe", "name": "Stripe", "enabled": True, "kind": "card", "env": "STRIPE_SECRET_KEY"},
    {"id": "flutterwave", "name": "Flutterwave", "enabled": True, "kind": "mobile_money", "env": "FLW_SECRET_KEY"},
    {"id": "paystack", "name": "Paystack", "enabled": False, "kind": "multi", "env": "PAYSTACK_SECRET_KEY"},
    {"id": "bank_transfer", "name": "R2MiLe bank transfer", "enabled": True, "kind": "bank_transfer", "env": None},
]

CATEGORIES = ["Solar & Energy", "Industrial Machinery", "Electronics", "Construction & Hardware", "Textiles & Apparel",
              "Medical Supplies", "Food & Beverage"]

AF = ["CM", "NG", "GH", "ZA", "CI", "KE"]
SUPPLIERS = [
    {"id": "sup_cn_shenzhen", "code": "R2M-CN-0412", "origin_country": "CN", "region": "Guangdong, China",
     "type": "Manufacturer", "legal_name": "[Sample] Shenzhen Electronics Co.", "contact_email": "sample-cn1@example.com",
     "contact_phone": "+86 000 0000 0000", "years": 11, "certifications": ["ISO 9001", "CE"], "audit_year": 2025},
    {"id": "sup_cn_ningbo", "code": "R2M-CN-0733", "origin_country": "CN", "region": "Zhejiang, China",
     "type": "Factory", "legal_name": "[Sample] Ningbo Hardware Works", "contact_email": "sample-cn2@example.com",
     "contact_phone": "+86 000 0000 0001", "years": 8, "certifications": ["ISO 9001"], "audit_year": 2025},
    {"id": "sup_cn_yiwu", "code": "R2M-CN-0958", "origin_country": "CN", "region": "Zhejiang, China",
     "type": "Wholesaler", "legal_name": "[Sample] Yiwu Textile Trading", "contact_email": "sample-cn3@example.com",
     "contact_phone": "+86 000 0000 0002", "years": 6, "certifications": ["OEKO-TEX"], "audit_year": 2024},
    {"id": "sup_eu_hamburg", "code": "R2M-EU-0118", "origin_country": "DE", "region": "Hamburg, Germany",
     "type": "Manufacturer", "legal_name": "[Sample] Hanse Maschinenbau GmbH", "contact_email": "sample-eu1@example.com",
     "contact_phone": "+49 000 000000", "years": 23, "certifications": ["ISO 9001", "CE", "TÜV"], "audit_year": 2025},
    {"id": "sup_eu_milano", "code": "R2M-EU-0245", "origin_country": "IT", "region": "Lombardy, Italy",
     "type": "Distributor", "legal_name": "[Sample] Lombardia Food Export Srl", "contact_email": "sample-eu2@example.com",
     "contact_phone": "+39 000 000000", "years": 15, "certifications": ["ISO 22000", "HACCP"], "audit_year": 2025},
]


def ship(mode, origin, incoterm, tmin, tmax, per_kg, min_charge=0):
    return {"mode": mode, "origin": origin, "incoterm": incoterm, "transit_min": tmin, "transit_max": tmax,
            "cost_per_kg": per_kg, "min_charge": min_charge, "destinations": AF}


PRODUCTS = [
    ("solar1", "Monocrystalline Solar Panel 550W", "Solar & Energy", "sup_cn_shenzhen", "USD", 50, 28.0,
     [(50, 92), (200, 86), (1000, 79)], 25, "/img/solar1.jpg", "8541.43", 35, [ship("sea", "Port of Shenzhen", "CIF", 32, 45, 0.38, 400), ship("air", "Shenzhen Bao'an (SZX)", "DAP", 6, 10, 5.4)]),
    ("solar2", "Hybrid Solar Inverter 5kW with MPPT", "Solar & Energy", "sup_cn_shenzhen", "USD", 20, 14.0,
     [(20, 310), (100, 285), (500, 262)], 30, "/img/solar2.jpg", "8504.40", 30, [ship("sea", "Port of Shenzhen", "FOB", 32, 45, 0.42, 300), ship("express", "Shenzhen Bao'an (SZX)", "DDP", 5, 8, 9.8)]),
    ("phones", "4G Android Smartphone 6.5\" (OEM)", "Electronics", "sup_cn_shenzhen", "USD", 100, 0.32,
     [(100, 58), (500, 53), (2000, 48)], 20, "/img/phones.jpg", "8517.13", 15, [ship("air", "Shenzhen Bao'an (SZX)", "DAP", 5, 9, 6.1), ship("express", "Hong Kong (HKG)", "DDP", 4, 7, 11.5)]),
    ("phones2", "Feature Phone Dual-SIM Bulk Pack", "Electronics", "sup_cn_shenzhen", "USD", 500, 0.12,
     [(500, 9.4), (2000, 8.6), (10000, 7.9)], 15, "/img/phones2.jpg", "8517.13", 12, [ship("sea", "Port of Shenzhen", "CIF", 30, 42, 0.45, 250), ship("air", "Shenzhen Bao'an (SZX)", "DAP", 5, 9, 6.1)]),
    ("tools", "Professional Hand Tool Set, 86 pcs", "Construction & Hardware", "sup_cn_ningbo", "USD", 200, 6.5,
     [(200, 24), (1000, 21.5), (5000, 19)], 25, "/img/tools.jpg", "8206.00", 20, [ship("sea", "Port of Ningbo", "FOB", 35, 48, 0.35, 300), ship("rail", "Yiwu Rail Terminal", "FCA", 25, 32, 0.9)]),
    ("hardware", "Steel Claw Hammer & Fastener Kit", "Construction & Hardware", "sup_cn_ningbo", "CNY", 500, 1.8,
     [(500, 42), (2000, 37), (10000, 33)], 20, "/img/hardware.jpg", "8205.20", 18, [ship("sea", "Port of Ningbo", "CIF", 35, 48, 2.6, 2000)]),
    ("fabric", "Printed Polyester Wax Fabric, 6-yard rolls", "Textiles & Apparel", "sup_cn_yiwu", "USD", 300, 1.1,
     [(300, 7.8), (1500, 6.9), (6000, 6.1)], 18, "/img/fabric.jpg", "5407.52", 25, [ship("sea", "Port of Ningbo", "CIF", 33, 46, 0.33, 250), ship("air", "Hangzhou (HGH)", "DAP", 6, 10, 5.0)]),
    ("gloves", "Nitrile Examination Gloves, powder-free (box of 100)", "Medical Supplies", "sup_cn_yiwu", "USD", 1000, 0.55,
     [(1000, 3.9), (5000, 3.45), (20000, 3.1)], 14, "/img/gloves.jpg", "4015.12", 30, [ship("sea", "Port of Ningbo", "CIF", 33, 46, 0.36, 300)]),
    ("machine", "CNC Vertical Machining Centre VMC-850", "Industrial Machinery", "sup_eu_hamburg", "EUR", 1, 4200,
     [(1, 48500), (3, 46200), (10, 43900)], 60, "/img/machine.jpg", "8457.10", 120, [ship("sea", "Port of Hamburg", "CIF", 21, 30, 0.22, 1500), ship("road", "Hamburg (via Mediterranean RoRo)", "DAP", 18, 26, 0.34, 1800)]),
    ("robot", "Industrial Robotic Arm, 6-axis 20kg payload", "Industrial Machinery", "sup_eu_hamburg", "EUR", 1, 260,
     [(1, 21800), (5, 20400), (20, 18900)], 45, "/img/robot.jpg", "8479.50", 60, [ship("sea", "Port of Hamburg", "CIF", 21, 30, 0.28, 800), ship("air", "Frankfurt (FRA)", "DAP", 4, 7, 4.2)]),
    ("textilefac", "Industrial Fabric Dyeing Line (turnkey)", "Industrial Machinery", "sup_eu_hamburg", "EUR", 1, 9800,
     [(1, 186000)], 90, "/img/textilefac.jpg", "8451.40", 500, [ship("sea", "Port of Hamburg", "CIF", 21, 30, 0.2, 4000)]),
    ("oil", "Extra Virgin Olive Oil, 1L glass (case of 12)", "Food & Beverage", "sup_eu_milano", "EUR", 200, 15.5,
     [(200, 58), (1000, 53), (4000, 49)], 10, "/img/oil.jpg", "1509.20", 40, [ship("sea", "Port of Genoa", "CIF", 14, 24, 0.3, 350), ship("road", "Milan (via Genoa RoRo)", "DAP", 16, 26, 0.42, 400)]),
]


async def seed():
    if not await db.settings.find_one({"_id": "global"}):
        await db.settings.insert_one({"_id": "global", **SETTINGS})
    for m in MARKETS:
        await db.markets.update_one({"code": m["code"]}, {"$setOnInsert": {
            **m, "active": True, "buyer_registration": True, "shipping_destination": True,
            "duty_pct": None, "vat_pct": None, "clearance_fee_usd": None}}, upsert=True)
    for p in PROVIDERS:
        await db.providers.update_one({"id": p["id"]}, {"$setOnInsert": p}, upsert=True)
    for c in CATEGORIES:
        await db.categories.update_one({"name": c}, {"$setOnInsert": {"name": c}}, upsert=True)
    for s in SUPPLIERS:
        await db.suppliers.update_one({"id": s["id"]}, {"$setOnInsert": {
            **s, "user_id": None, "is_sample": True, "marketplace_verification": "verified",
            "payment_verification": "not_started", "order_acceptance": True, "payout_eligible": False,
            "payout_account": None, "documents": [], "created_at": now()}}, upsert=True)
    for (pid, title, cat, sid, cur, moq, kg, tiers, lead, img, hs, cbm_x, shipping) in PRODUCTS:
        await db.products.update_one({"id": f"prd_{pid}"}, {"$setOnInsert": {
            "id": f"prd_{pid}", "title": title, "category": cat, "supplier_id": sid, "currency": cur, "moq": moq,
            "unit_weight_kg": kg, "unit_volume_cbm": round(cbm_x / 1000, 3),
            "tiers": [{"min_qty": q, "unit_price": p} for q, p in tiers], "lead_time_days": lead,
            "images": [img], "hs_code": hs, "shipping_options": [{"id": f"sh_{pid}_{i}", **s} for i, s in enumerate(shipping)],
            "description": f"{title}. Sample listing for demonstration; specifications, prices and freight rates are entered by the supplier and must be confirmed by quotation.",
            "status": "approved", "is_sample": True, "created_at": now()}}, upsert=True)
    await db.products.update_many({"condition": {"$exists": False}}, {"$set": {
        "condition": "new", "grade": "new_sealed", "verification_level": "supplier_declared", "brand": "", "model": "",
        "warranty": "", "condition_notes": "", "attributes": {}}})
