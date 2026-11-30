"""Shared helpers for the FH6 atlas tools (standard library only)."""
import collections
import hashlib
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = Path(os.environ.get("FH6_SITE", ROOT)).resolve()
DATA = SITE / "data"
LAST_GOOD = DATA / "last-good"
HISTORY = Path(os.environ.get("FH6_HISTORY", ROOT / "data-history")).resolve()
REPORTS = ROOT / "reports"

# Dataset -> (filename, needed when the page starts).
DATASETS = {
    "catalog": ("catalog.json", True),
    "tunes": ("tunes.json", False),
    "recommendations": ("recommendations.json", False),
    "i18n": ("i18n.json", True),
    "map": ("map.json", True),
    "liveries": ("liveries.json", False),
    "rankings": ("track-rankings.json", False),
}


def sha256(text):
    if isinstance(text, str):
        text = text.encode("utf-8")
    return hashlib.sha256(text).hexdigest()


def canon(value):
    """Stable text of a JSON value that keeps key order and list order (order is part of the data)."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def read_text(path):
    return Path(path).read_bytes().decode("utf-8")


def write_text(path, text):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_bytes(text.encode("utf-8"))
    tmp.replace(path)


def domain_counts(name, value):
    c = collections.OrderedDict()
    if name == "catalog":
        c["series"] = len(value.get("series", {}))
        c["cars"] = len(value.get("cars", {}))
        c["rewards"] = len(value.get("rewards", []))
        c["guideWeeks.series"] = len(value.get("guideWeeks", {}))
        c["guideWeeks.tasks"] = sum(len(rows) for weeks in value.get("guideWeeks", {}).values() for rows in weeks.values())
        c["guidePlans"] = len(value.get("guidePlans", {}))
        c["guidePermanent"] = len(value.get("guidePermanent", []))
        c["auctionChannels"] = len(value.get("auctionChannels", {}))
        c["acquisitionGuides"] = len(value.get("acquisitionGuides", {}))
        c["mapPointPhotos"] = len(value.get("mapPointPhotos", {}))
        inv = value.get("aftermarketInventory", {}).get("sites", {})
        c["aftermarket.sites"] = len(inv)
        c["aftermarket.records"] = sum(len(site.get("vehicles", [])) + sum(len(b.get("vehicles", [])) for b in site.get("bays", []) or [])
                                       for site in inv.values())
        c["aftermarketCarPhotos"] = len(value.get("aftermarketCarPhotos", {}))
        c["weeklyTreasureChest.id"] = (value.get("weeklyTreasureChest") or {}).get("id")
        c["keys"] = list(value.keys())
    elif name == "tunes":
        c["cars"] = len(value.get("cars", []))
        c["tunes.cars"] = len(value.get("tunes", {}))
        c["tunes.entries"] = sum(len(v) for v in value.get("tunes", {}).values())
        c["sources"] = len(value.get("sources", []))
    elif name == "recommendations":
        c["records"] = len(value.get("records", []))
    elif name == "i18n":
        c["strings"] = len(value.get("strings", {}))
        c["cars"] = len(value.get("cars", {}))
    elif name == "liveries":
        c["packs"] = len(value)
        c["designs"] = sum(len(p.get("designs", [])) for p in value)
    elif name == "rankings":
        tracks = value.get("tracks", [])
        boards = value.get("boards", [])
        runs = value.get("runs", [])
        rows = [row for b in boards for row in b.get("rows", [])]
        c["tracks"] = len(tracks)
        c["tracks.weekly"] = sum(1 for t in tracks if t.get("board") == "weekly")
        c["boards"] = len(boards)
        c["boards.rows"] = len(rows)
        c["runs"] = len(runs)
        c["rows.withCode"] = sum(1 for r in rows if r.get("code"))
        c["runs.withCode"] = sum(1 for r in runs if r.get("code"))
        verified = lambda item: any(l.get("kind") == "verified" for l in item.get("links", []) or [])
        c["rows.verified"] = sum(1 for r in rows if verified(r))
        c["runs.verified"] = sum(1 for r in runs if verified(r))
        combos = {(b["trackId"], b["class"]) for b in boards for r in b.get("rows", []) if r.get("code")}
        combos |= {(r["trackId"], r["class"]) for r in runs if r.get("code")}
        c["combos.withCode"] = len(combos)
    elif name == "map":
        c["points"] = len(value.get("points", []))
        c["points.byLayer"] = dict(collections.Counter(p.get("layer") for p in value.get("points", [])))
        c["spots"] = len(value.get("spots", []))
    return c
