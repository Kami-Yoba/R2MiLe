from fastapi import HTTPException

from core import convert, money

INCOTERMS = {
    "EXW": {"freight": "Buyer", "export_clearance": "Buyer", "insurance": "Buyer", "import_clearance": "Buyer",
            "duties": "Buyer", "delivery": "Buyer", "note": "Goods made available at the supplier's premises."},
    "FCA": {"freight": "Buyer", "export_clearance": "Supplier", "insurance": "Buyer", "import_clearance": "Buyer",
            "duties": "Buyer", "delivery": "Buyer", "note": "Supplier hands goods to the buyer's carrier, export-cleared."},
    "FOB": {"freight": "Buyer", "export_clearance": "Supplier", "insurance": "Buyer", "import_clearance": "Buyer",
            "duties": "Buyer", "delivery": "Buyer", "note": "Risk passes once goods are on board at the origin port."},
    "CIF": {"freight": "Supplier", "export_clearance": "Supplier", "insurance": "Supplier", "import_clearance": "Buyer",
            "duties": "Buyer", "delivery": "Buyer", "note": "Supplier pays freight and minimum insurance to the destination port."},
    "DAP": {"freight": "Supplier", "export_clearance": "Supplier", "insurance": "Supplier", "import_clearance": "Buyer",
            "duties": "Buyer", "delivery": "Supplier", "note": "Delivered to the named place, not import-cleared."},
    "DDP": {"freight": "Supplier", "export_clearance": "Supplier", "insurance": "Supplier", "import_clearance": "Supplier",
            "duties": "Supplier", "delivery": "Supplier", "note": "Supplier delivers cleared, duties paid."},
}


def unit_price(product: dict, qty: int) -> float:
    if qty < product["moq"]:
        raise HTTPException(400, f"Minimum order quantity is {product['moq']}")
    price = None
    for t in sorted(product["tiers"], key=lambda t: t["min_qty"]):
        if qty >= t["min_qty"]:
            price = t["unit_price"]
    return price if price is not None else product["tiers"][0]["unit_price"]


def commission_rate(settings: dict, supplier: dict, category: str, country: str) -> tuple[float, str]:
    if supplier.get("commission_pct") is not None:
        return float(supplier["commission_pct"]), "contract"
    rules = settings.get("commission_rules") or []
    for scope, key in (("supplier", supplier["id"]), ("category", category), ("country", country)):
        for r in rules:
            if r.get("scope") == scope and r.get("key") == key:
                return float(r["rate_pct"]), scope
    return float(settings.get("commission_default_pct", 5.0)), "global"


def breakdown(*, currency: str, product_value: float, freight: float, settings: dict, market: dict,
              rates: dict, rate_pct: float, rate_source: str, incoterm: str) -> dict:
    ins_pct = settings.get("insurance_pct")
    insurance = (product_value + freight) * ins_pct / 100 if ins_pct else None
    cif = product_value + freight + (insurance or 0)
    duties = cif * market["duty_pct"] / 100 if market.get("duty_pct") is not None else None
    taxes = (cif + (duties or 0)) * market["vat_pct"] / 100 if market.get("vat_pct") is not None else None
    clearance = convert(market["clearance_fee_usd"], "USD", currency, rates) if market.get("clearance_fee_usd") is not None else None
    commission = product_value * rate_pct / 100
    collected = product_value + freight + (insurance or 0) + commission
    landed = collected + (duties or 0) + (taxes or 0) + (clearance or 0)
    r = lambda v: None if v is None else money(v, currency)
    return {
        "currency": currency, "product_value": r(product_value), "freight": r(freight), "insurance": r(insurance),
        "duties_est": r(duties), "taxes_est": r(taxes), "clearance_est": r(clearance),
        "commission_pct": rate_pct, "commission_source": rate_source, "commission": r(commission),
        "amount_due": r(collected), "landed_total_est": r(landed), "incoterm": incoterm,
        "responsibilities": INCOTERMS.get(incoterm, {}),
        "unconfigured": [k for k, v in (("insurance", insurance), ("duties", duties), ("taxes", taxes),
                                        ("clearance", clearance)) if v is None],
    }


def freight_cost(product: dict, option: dict, qty: int) -> float:
    return max(option.get("min_charge", 0), option["cost_per_kg"] * product["unit_weight_kg"] * qty)


def find_option(product: dict, option_id: str, country: str) -> dict:
    for o in product.get("shipping_options", []):
        if o["id"] == option_id:
            if country not in o.get("destinations", []):
                raise HTTPException(400, "Shipping option not available to this destination")
            return o
    raise HTTPException(400, "Unknown shipping option")
