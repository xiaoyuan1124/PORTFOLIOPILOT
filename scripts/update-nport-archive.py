"""Download pinned public N-PORT filings; no live/current holding claim.
Python standard library only. Never publishes unvalidated XML or partial rows.
"""
import datetime as dt
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "src/lib/overseas-etf-source-manifest.json"
OUT = ROOT / "public/data"
LIMIT = 15_000_000
NS = "{http://www.sec.gov/edgar/nport}"

def one(parent, tag, required=True):
    rows = parent.findall(NS + tag)
    if len(rows) > 1 or (required and not rows):
        raise ValueError("missing or duplicate field: " + tag)
    return rows[0] if rows else None

def field(parent, tag, required=True):
    el = one(parent, tag, required)
    return (el.text or "").strip() if el is not None else ""

def number(value):
    if not re.fullmatch(r"-?\d+(?:\.\d+)?", value):
        raise ValueError("invalid numeric field")
    v = float(value)
    if not math.isfinite(v):
        raise ValueError("non-finite numeric field")
    return v

def parse(raw, source, today):
    if len(raw) > LIMIT:
        raise ValueError("XML size limit exceeded")
    xml = raw.decode("utf-8-sig")
    if re.search(r"<!DOCTYPE|<!ENTITY", xml, re.I):
        raise ValueError("DTD/entity declaration rejected")
    root = ET.fromstring(xml)
    if root.tag != NS + "edgarSubmission":
        raise ValueError("not SEC N-PORT XML")
    header = one(root, "headerData")
    if field(header, "submissionType") not in ("NPORT-P", "NPORT-P/A"):
        raise ValueError("not a public N-PORT filing")
    filing = source["filing"]
    form = one(root, "formData")
    gen = one(form, "genInfo")
    as_of = field(gen, "repPdDate")
    if (as_of != filing["asOf"] or dt.date.fromisoformat(as_of) > today
        or field(gen, "regCik").lstrip("0") != filing["cik"]
        or field(gen, "seriesId") != filing["series"]):
        raise ValueError("pinned series, registrant or report date mismatch")
    # An official series filing reports shared portfolio assets, not an ETF-only class NAV.
    header_series = list(header.iter(NS + "seriesClassInfo"))
    if len(header_series) != 1 or field(header_series[0], "seriesId") != filing["series"]:
        raise ValueError("header series mismatch")
    if filing["classId"] not in [(v.text or "").strip() for v in header_series[0].findall(NS+"classId")]:
        raise ValueError("ETF share class absent from filing header")
    net_assets = number(field(one(form, "fundInfo"), "netAssets"))
    if net_assets <= 0:
        raise ValueError("invalid net assets")
    positions = one(form, "invstOrSecs").findall(NS + "invstOrSec")
    if not 5 <= len(positions) <= 25000:
        raise ValueError("position count out of range")
    rows = []
    for row in positions:
        if field(row, "assetCat", False) != "EC" or field(row, "issuerCat", False) != "CORP":
            continue
        if field(row, "payoffProfile", False) != "Long" or field(row, "units", False) != "NS":
            continue
        value = number(field(row, "valUSD"))
        weight = number(field(row, "pctVal"))
        shares = number(field(row, "balance"))
        if min(value, weight, shares) < 0 or abs(value / net_assets * 100 - weight) > .02:
            raise ValueError("stock weight inconsistent with net assets")
        ids = one(row, "identifiers", False)
        def identifier(tag):
            item = one(ids, tag, False) if ids is not None else None
            return (item.get("value", "").strip() if item is not None else "")
        name, title = field(row, "name"), field(row, "title")
        if not name or not title:
            raise ValueError("missing stock name")
        rows.append(dict(name=name, title=title, isin=identifier("isin"),
            cusip=field(row,"cusip",False), ticker=identifier("ticker"),
            country=field(row,"invCountry",False), weightPct=weight, valueUsd=value, shares=shares))
    if not rows:
        raise ValueError("no eligible common stock positions")
    return dict(asOf=as_of, series=filing["series"], netAssets=net_assets,
                rows=sorted(rows, key=lambda r: -r["weightPct"]),
                excluded=len(positions)-len(rows), totalPositions=len(positions),
                stockWeightPct=sum(r["weightPct"] for r in rows))

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def download(url, contact):
    if not re.fullmatch(r"https://www\.sec\.gov/Archives/edgar/data/\d+/\d{18}/primary_doc\.xml", url):
        raise ValueError("unexpected source URL")
    req = urllib.request.Request(url, headers={
        "User-Agent": "PortfolioPilot ETF research " + contact,
        "Accept": "application/xml,text/xml",
        "Accept-Encoding": "identity"})
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=25) as response:
        if response.status != 200:
            raise ValueError("unexpected HTTP status")
        raw = response.read(LIMIT + 1)
    return raw

def main():
    contact = os.environ.get("SEC_CONTACT_EMAIL", "").strip()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", contact):
        print("SEC N-PORT refresh skipped: configure authorized SEC_CONTACT_EMAIL.")
        return 0
    sources = json.loads(MANIFEST.read_text(encoding="utf-8"))
    failed = False
    for source in sources:
        filing = source.get("filing")
        if not filing:
            continue
        path = OUT / ("us-nport-" + source["symbol"].lower() + ".json")
        tmp = path.with_suffix(".json.tmp")
        try:
            if path.exists():
                previous = json.loads(path.read_text(encoding="utf-8"))
                if (previous.get("version") == 1 and previous.get("sourceUrl") == filing["xmlUrl"]
                    and previous.get("fundKey") == source["key"]
                    and previous.get("research", {}).get("asOf") == filing["asOf"]
                    and previous.get("research", {}).get("rows")):
                    print(source["symbol"], "pinned archival filing already cached")
                    continue
            raw = download(filing["xmlUrl"], contact)
            result = parse(raw, source, dt.datetime.now(dt.timezone.utc).date())
            cache = dict(version=1, fundKey=source["key"], sourceUrl=filing["xmlUrl"],
                fetchedAt=dt.datetime.now(dt.timezone.utc).isoformat(),
                sha256=hashlib.sha256(raw).hexdigest(), research=result)
            tmp.write_text(json.dumps(cache, ensure_ascii=False, separators=(",",":"), allow_nan=False)+"\n", encoding="utf-8")
            tmp.replace(path)
            print(source["symbol"], result["asOf"], len(result["rows"]), "stock rows")
        except Exception as exc:
            tmp.unlink(missing_ok=True)
            # Avoid logging addresses, request headers, or raw bodies.
            print(source["symbol"], "refresh failed; previous cache retained:", type(exc).__name__, file=sys.stderr)
            failed = True
    return int(failed)

if __name__ == "__main__":
    sys.exit(main())
