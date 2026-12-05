"""Discover and download public N-PORT filings; no live/current holding claim.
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
import urllib.parse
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

def parse(raw, source, today, *, discovered=False):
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
    if ((not discovered and as_of != filing["asOf"]) or dt.date.fromisoformat(as_of) > today
        or field(gen, "regCik").lstrip("0") != filing["cik"]
        or field(gen, "seriesId") != filing["series"]):
        raise ValueError("series, registrant or report date mismatch")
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

ATOM = "{http://www.w3.org/2005/Atom}"
INDEX_RE = re.compile(r"https://www\.sec\.gov/Archives/edgar/data/(\d+)/(\d{18})/(\d{10}-\d{2}-\d{6})-index\.html?")
XML_RE = re.compile(r"https://www\.sec\.gov/Archives/edgar/data/\d+/\d{18}/primary_doc\.xml")

def feed_url(series):
    if not re.fullmatch(r"S\d{9}", series):
        raise ValueError("invalid series ID")
    return "https://www.sec.gov/cgi-bin/browse-edgar?" + urllib.parse.urlencode(
        dict(action="getcompany", CIK=series, type="NPORT-P", owner="exclude", count=10, output="atom"))

def parse_discovery(raw):
    if len(raw) > 1_000_000 or re.search(rb"<!DOCTYPE|<!ENTITY", raw, re.I):
        raise ValueError("invalid Atom feed")
    root = ET.fromstring(raw)
    if root.tag != ATOM + "feed":
        raise ValueError("not an EDGAR Atom feed")
    candidates = {}
    for entry in root.findall(ATOM+"entry"):
        forms = {v.get("term") for v in entry.findall(ATOM+"category")}
        if not forms.intersection({"NPORT-P","NPORT-P/A"}):
            continue
        updated = entry.findtext(ATOM+"updated") or ""
        try:
            stamp = dt.datetime.fromisoformat(updated.replace("Z","+00:00"))
            if stamp.tzinfo is None:
                continue
        except ValueError:
            continue
        for link in entry.findall(ATOM+"link"):
            if link.get("rel") != "alternate":
                continue
            index = link.get("href","")
            if index.startswith("/Archives/edgar/data/"):
                index="https://www.sec.gov"+index
            match = INDEX_RE.fullmatch(index)
            if not match or match[2] != match[3].replace("-",""):
                continue
            # Use the archive directory reported by EDGAR, not a guessed filer CIK.
            xml_url = index.rsplit("/",1)[0]+"/primary_doc.xml"
            candidates[xml_url] = max(stamp, candidates.get(xml_url,stamp))
    return sorted(candidates,key=lambda url:(candidates[url],url),reverse=True)[:2]

def request(url, contact, limit):
    req = urllib.request.Request(url, headers={
        "User-Agent":"PortfolioPilot ETF research "+contact,
        "Accept":"application/xml,text/xml,application/atom+xml",
        "Accept-Encoding":"identity"})
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=12) as response:
        if response.status != 200:
            raise ValueError("unexpected HTTP status")
        raw = response.read(limit+1)
    if len(raw)>limit:
        raise ValueError("response too large")
    return raw

def download(url, contact):
    if not XML_RE.fullmatch(url):
        raise ValueError("unexpected source URL")
    return request(url,contact,LIMIT)

def discover(source,contact):
    return parse_discovery(request(feed_url(source["filing"]["series"]),contact,1_000_000))

def make_cache(source,url,raw,today,discovered=False):
    result=parse(raw,source,today,discovered=discovered)
    filing=source["filing"]
    return dict(version=2,fundKey=source["key"],sourceUrl=url,
        registrantCik=filing["cik"],classId=filing["classId"],
        fetchedAt=dt.datetime.now(dt.timezone.utc).isoformat(),
        sha256=hashlib.sha256(raw).hexdigest(),research=result)

def choose_archive(previous, candidates):
    # A later retrieval timestamp is not a later holdings date.
    best=previous
    for candidate in candidates:
        if best is None or candidate["research"]["asOf"]>best["research"]["asOf"]:
            best=candidate
    return best

def valid_previous(cache, source, today):
    if not isinstance(cache,dict):
        return False
    filing=source["filing"]
    research=cache.get("research",{})
    try:
        as_of=dt.date.fromisoformat(research["asOf"])
        if as_of>today or cache.get("fundKey")!=source["key"] or research.get("series")!=filing["series"] or not research.get("rows"):
            return False
        stamp=dt.datetime.fromisoformat(cache["fetchedAt"].replace("Z","+00:00"))
        if (stamp.tzinfo is None or stamp>dt.datetime.now(dt.timezone.utc)
            or stamp.date()<as_of or not re.fullmatch(r"[a-f0-9]{64}",cache["sha256"])):
            return False
        rows=research["rows"]
        assets=research["netAssets"]
        if (not isinstance(rows,list) or not isinstance(assets,(int,float))
            or not math.isfinite(assets) or assets<=0
            or not 5<=research["totalPositions"]<=25000
            or research["excluded"]<0 or len(rows)+research["excluded"]!=research["totalPositions"]):
            return False
        for row in rows:
            if not all(isinstance(row[k],str) for k in ("name","title","isin","cusip","ticker","country")):
                return False
            if not all(isinstance(row[k],(int,float)) and math.isfinite(row[k]) and row[k]>=0 for k in ("weightPct","valueUsd","shares")):
                return False
            if abs(row["valueUsd"]/assets*100-row["weightPct"])>.02:
                return False
        if not math.isfinite(research["stockWeightPct"]) or abs(sum(row["weightPct"] for row in rows)-research["stockWeightPct"])>1e-6:
            return False
        if cache.get("version")==1:
            return cache.get("sourceUrl")==filing["xmlUrl"] and research["asOf"]==filing["asOf"]
        return (cache.get("version")==2 and cache.get("registrantCik")==filing["cik"]
            and cache.get("classId")==filing["classId"] and bool(XML_RE.fullmatch(cache.get("sourceUrl",""))))
    except (ValueError,KeyError,TypeError,AttributeError):
        return False

def main():
    contact=os.environ.get("SEC_CONTACT_EMAIL","").strip()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+",contact):
        print("SEC N-PORT refresh skipped: configure authorized SEC_CONTACT_EMAIL.")
        return 0
    sources=json.loads(MANIFEST.read_text(encoding="utf-8"))
    today=dt.datetime.now(dt.timezone.utc).date()
    failed=False
    for source in sources:
        filing=source.get("filing")
        if not filing:
            continue
        path=OUT/("us-nport-"+source["symbol"].lower()+".json")
        tmp=path.with_suffix(".json.tmp")
        previous=None
        try:
            if path.exists():
                try:
                    cached=json.loads(path.read_text(encoding="utf-8"))
                    if valid_previous(cached,source,today):
                        previous=cached
                except (ValueError,OSError):
                    pass
            try:
                urls=discover(source,contact)
            except Exception as exc:
                print(source["symbol"],"discovery unavailable:",type(exc).__name__,file=sys.stderr)
                urls=[]
            candidates=[]
            # Prefer existing valid data over re-downloading a pinned fallback on each run.
            for url in urls:
                if previous and previous["sourceUrl"]==url:
                    continue
                try:
                    candidates.append(make_cache(source,url,download(url,contact),today,True))
                except Exception as exc:
                    print(source["symbol"],"candidate rejected:",type(exc).__name__,file=sys.stderr)
            if not candidates and previous is None and filing["xmlUrl"] not in urls:
                raw=download(filing["xmlUrl"],contact)
                candidates.append(make_cache(source,filing["xmlUrl"],raw,today))
            best=choose_archive(previous,candidates)
            if best is None:
                raise ValueError("no validated fund archive")
            if best is previous:
                print(source["symbol"],"retained previous verified report",best["research"]["asOf"])
                continue
            tmp.write_text(json.dumps(best,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
            tmp.replace(path)
            print(source["symbol"],best["research"]["asOf"],len(best["research"]["rows"]),"stock rows")
        except Exception as exc:
            tmp.unlink(missing_ok=True)
            print(source["symbol"],"refresh failed; previous cache retained:",type(exc).__name__,file=sys.stderr)
            failed=True
    return int(failed)

if __name__ == "__main__":
    sys.exit(main())
