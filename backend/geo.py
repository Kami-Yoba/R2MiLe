import gzip
import json
from functools import lru_cache
from pathlib import Path

from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/geo")


@lru_cache(maxsize=1)
def _data() -> dict:
    rows = json.load(gzip.open(Path(__file__).parent / "data" / "geo.json.gz", "rt"))
    return {c["iso2"]: c for c in rows}


def _country(iso2: str) -> dict:
    c = _data().get(iso2.upper())
    if not c:
        raise HTTPException(404, "Unknown country")
    return c


def valid_location(country: str, state: str, city: str) -> bool:
    c = _data().get((country or "").upper())
    if not c:
        return False
    s = next((s for s in c["states"] if s["name"] == state), None)
    if not c["states"]:
        return True
    if not s:
        return False
    return not s["cities"] or city in s["cities"]


@router.get("/countries")
def countries():
    return [{"iso2": c["iso2"], "name": c["name"], "phone": c["phone"], "region": c["region"]} for c in _data().values()]


@router.get("/{iso2}/states")
def states(iso2: str):
    return [{"code": s["code"], "name": s["name"]} for s in _country(iso2)["states"]]


@router.get("/{iso2}/cities")
def cities(iso2: str, state: str):
    s = next((s for s in _country(iso2)["states"] if s["name"] == state), None)
    if not s:
        raise HTTPException(404, "Unknown state")
    return s["cities"]
