import datetime as dt
import importlib.util
import json
from pathlib import Path
import unittest

spec=importlib.util.spec_from_file_location("nport",Path(__file__).with_name("update-nport-archive.py"))
nport=importlib.util.module_from_spec(spec)
spec.loader.exec_module(nport)
source=json.loads(nport.MANIFEST.read_text(encoding="utf-8"))[0]
filing=source["filing"]
today=dt.date(2026,12,5)

def sample(series=filing["series"],class_id=filing["classId"],as_of=filing["asOf"],weight="10"):
    positions="".join(f"<invstOrSec><name>Fixture {i}</name><title>Common</title><cusip>TEST{i}</cusip><identifiers><ticker value='TEST{i}'/></identifiers><balance>10</balance><units>NS</units><valUSD>100</valUSD><pctVal>{weight}</pctVal><payoffProfile>Long</payoffProfile><assetCat>EC</assetCat><issuerCat>{'RF' if i==4 else 'CORP'}</issuerCat><invCountry>US</invCountry></invstOrSec>" for i in range(5))
    return f"""<edgarSubmission xmlns="http://www.sec.gov/edgar/nport"><headerData><submissionType>NPORT-P</submissionType><filerInfo><seriesClassInfo><seriesId>{series}</seriesId><classId>{class_id}</classId></seriesClassInfo></filerInfo></headerData><formData><genInfo><regCik>0000036405</regCik><seriesId>{series}</seriesId><repPdDate>{as_of}</repPdDate></genInfo><fundInfo><netAssets>1000</netAssets></fundInfo><invstOrSecs>{positions}</invstOrSecs></formData></edgarSubmission>""".encode()

class NportArchiveTests(unittest.TestCase):
    def test_weights_unchanged(self):
        result=nport.parse(sample(),source,today)
        self.assertEqual(result["stockWeightPct"],40)
        self.assertEqual(result["excluded"],1)
        self.assertEqual(result["totalPositions"],5)
        self.assertEqual(result["rows"][0]["ticker"],"TEST0")
    def test_wrong_series_class_date_and_weight(self):
        for raw in (sample(series="S000000001"),sample(class_id="C000000001"),sample(as_of="2026-08-31"),sample(weight="11")):
            with self.subTest(raw=raw[:150]), self.assertRaises(ValueError):
                nport.parse(raw,source,today)
    def test_unsafe_or_non_xml(self):
        for raw in (b"<!DOCTYPE x><x/>",b"<html/>",b"x"*(nport.LIMIT+1)):
            with self.assertRaises(ValueError):
                nport.parse(raw,source,today)

    def test_discovery_uses_reported_archive_path_and_rejects_wrong_forms(self):
        def entry(url,form="NPORT-P",updated="2026-11-27T14:00:00Z"):
            return f'<entry><category term="{form}"/><updated>{updated}</updated><link rel="alternate" href="{url}"/></entry>'
        base="https://www.sec.gov/Archives/edgar/data/1832433/000003640526000657/"
        index=base+"0000036405-26-000657-index.htm"
        old="https://www.sec.gov/Archives/edgar/data/36405/000003640526000063/0000036405-26-000063-index.html"
        feed='<feed xmlns="http://www.w3.org/2005/Atom">'+entry(index)+entry(old,updated="2026-03-01T00:00:00Z")+entry(index.replace("www.sec.gov","evil.example"))+entry(index.replace("0000036405-26-000657","0000036405-26-000658"))+entry(index,form="13F-HR")+"</feed>"
        self.assertEqual(nport.parse_discovery(feed.encode()),[base+"primary_doc.xml",old.rsplit("/",1)[0]+"/primary_doc.xml"])
        self.assertIn("CIK=S000002839",nport.feed_url(filing["series"]))
        with self.assertRaises(ValueError):
            nport.parse_discovery(b"<html/>")

    def test_new_report_date_and_no_rollback(self):
        old={"research":{"asOf":"2026-09-30"}}
        new={"research":{"asOf":"2026-10-31"}}
        older={"research":{"asOf":"2026-08-31"}}
        self.assertIs(nport.choose_archive(old,[older]),old)
        self.assertIs(nport.choose_archive(old,[new,older]),new)
        self.assertIs(nport.choose_archive(old,[{"research":{"asOf":"2026-09-30"}}]),old)
        self.assertEqual(nport.parse(sample(as_of="2026-10-31"),source,today,discovered=True)["asOf"],"2026-10-31")
        with self.assertRaises(ValueError):
            nport.parse(sample(as_of="2026-12-31"),source,today,discovered=True)

if __name__=="__main__":
    unittest.main()
