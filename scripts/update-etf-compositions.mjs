import { readFile, writeFile, rename } from "node:fs/promises";
import { applySectorMap, normalizeDate, parseIssuerComposition, parseNomuraFundAssetsPayload, parseStrictDomesticIssuer, validateOfficialEtfAsOf, parseOfficialListedStockMaster, verifiedDomesticStockIdentity, selectEtfRefreshSources } from "./lib/etf-composition-data.mjs";
import { parseYuantaStockComposition } from "./lib/yuanta-holdings.mjs";
import { mergeEtfCompositionHistory } from "./lib/etf-composition-history.mjs";

const OUTPUT = "public/data/tw-etf-compositions.json";
const REVENUE = "public/data/tw-revenue.json";

const SOURCES = [
  ...[
    ["0050","1066","元大台灣50",45],
    ["0051","1078","元大中型100",90],
    ["0053","1081","元大科技市值",150],
    ["0055","1083","元大MSCI金融",10],
    ["0056","1084","元大高股息",45],
    ["006203","1103","元大MSCI台灣",60],
    ["00713","1164","元大台灣高息低波",45],
    ["00850","1198","元大臺灣ESG永續",90],
    ["00940","1245","元大台灣價值高息",45]
  ].map(([etfSymbol,fundId,etfName,minStocks])=>({
    adapter:"yuanta_ssr",etfSymbol,etfName,fundId,minStocks,sourceName:"元大投信官方持股比重",
    sourceUrl:"https://www.yuantaetfs.com/product/detail/"+etfSymbol+"/ratio"
  })),
  {
    adapter:"yuanta_ssr",group:"expansion",etfSymbol:"006201",etfName:"元大富櫃50",fundId:"1099",minStocks:45,
    sourceName:"元大投信官方持股比重",sourceUrl:"https://www.yuantaetfs.com/product/detail/006201/ratio"
  },
  {
    adapter: "nomura_fund_assets",
    etfSymbol: "00935",
    etfName: "野村臺灣新科技50",
    sourceName: "野村投信官方持股比重",
    sourceUrl: "https://www.nomurafunds.com.tw/ETFWEB/product-description?fundNo=00935&tab=Shareholding"
  },
  {
    adapter: "nomura_fund_assets",
    etfSymbol: "00944",
    etfName: "野村趨勢動能高息",
    sourceName: "野村投信官方持股比重",
    sourceUrl: "https://www.nomurafunds.com.tw/ETFWEB/product-description?fundNo=00944&tab=Shareholding"
  },
  ...[["00980A","野村臺灣智慧優選"],["00985A","野村臺灣增強50"]].map(([etfSymbol,etfName])=>({
    adapter:"nomura_fund_assets",etfSymbol,etfName,sourceName:"野村投信官方持股比重",
    sourceUrl:"https://www.nomurafunds.com.tw/ETFWEB/product-description?fundNo="+etfSymbol+"&tab=Shareholding"
  })),
  {
    adapter:"strict_domestic_html",etfSymbol:"00407A",etfName:"主動凱基台灣",sourceName:"凱基投信",
    sourceUrl:"https://www.kgifund.com.tw/Fund/Detail?fundID=J024",datePatterns:[/持股比重\s*\((20\d{2}[\/-]\d{2}[\/-]\d{2})\)/]
  },
  {
    adapter:"strict_domestic_html",etfSymbol:"00410A",etfName:"主動永豐台灣科技",sourceName:"永豐投信",
    sourceUrl:"https://sitc.sinopac.com/SinopacEtfs/Etfs/SinglePcf/00410A",datePatterns:[/資料日期\s*[:：]\s*(20\d{2}[\/-]\d{2}[\/-]\d{2})/]
  },
  ...[
    ["006204","永豐臺灣加權",200],["00888","永豐台灣ESG",45],
    ["00901","永豐智能車供應鏈",45],["00907","永豐優息存股",25],["00930","永豐ESG低碳高息",35]
  ].map(([etfSymbol,etfName,minStocks])=>({
    adapter:"strict_domestic_html",group:"expansion",etfSymbol,etfName,minStocks,minWeight:80,
    sourceName:"永豐投信",sourceUrl:"https://sitc.sinopac.com/SinopacEtfs/Etfs/SinglePcf/"+etfSymbol,
    datePatterns:[/資料日期\s*[:：]\s*(20\d{2}[\/-]\d{2}[\/-]\d{2})/]
  })),
  ...[
    ["00915","凱基優選高股息30","J015",25],
    ["00952","凱基台灣AI50","J020",45],
    ["00938","凱基優選30","J017",25]
  ].map(([etfSymbol,etfName,fundId,minStocks])=>({
    adapter:"strict_domestic_html",group:"expansion_kgi",etfSymbol,etfName,minStocks,minWeight:80,
    sourceName:"凱基投信",sourceUrl:"https://www.kgifund.com.tw/Fund/Detail?fundID="+fundId,
    datePatterns:[/持股比重\s*\((20\d{2}[\/-]\d{2}[\/-]\d{2})\)/]
  })),
  {
    adapter: "issuer_html",
    etfSymbol: "009816",
    etfName: "凱基台灣TOP50",
    sourceName: "凱基投信",
    sourceUrl: "https://www.kgifund.com.tw/Fund/Detail?fundID=J023",
    datePatterns: [
      /持股比重\s*\((20\d{2}[\/-]\d{2}[\/-]\d{2})\)/,
      /最新淨值\s*\((20\d{2}[\/-]\d{2}[\/-]\d{2})\)/
    ]
  }
];

async function withRetry(label, task, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt === attempts) break;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${label} failed`);
}

async function fetchHtml(source) {
  return withRetry(source.etfSymbol, async () => {
    const response = await fetch(source.sourceUrl, {
      headers: {
        "user-agent": "Mozilla/5.0 PortfolioPilot/0.79 (+https://github.com/xiaoyuan1124/PORTFOLIOPILOT)",
        accept: "text/html,application/xhtml+xml"
      },
      signal: AbortSignal.timeout(source.group?.startsWith("expansion")?25000:30000)
    });
    if (!response.ok) throw new Error(`${source.etfSymbol} 官方頁面 HTTP ${response.status}`);
    const html = await response.text();
    if (html.length < 1000) throw new Error(`${source.etfSymbol} 官方頁面內容異常短。`);
    return html;
  }, source.group?.startsWith("expansion")?1:3);
}

const NOMURA_API = "https://www.nomurafunds.com.tw/API/ETFAPI/api/";

function taipeiDateKey() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const byType = new Map(parts.map((part) => [part.type, part.value]));
  return `${byType.get("year")}-${byType.get("month")}-${byType.get("day")}`;
}

async function postNomura(path, body) {
  return withRetry(`Nomura ${path}`, async () => {
    const response = await fetch(NOMURA_API + path, {
      method: "POST",
      headers: {
        "user-agent": "Mozilla/5.0 PortfolioPilot/0.79 (+https://github.com/xiaoyuan1124/PORTFOLIOPILOT)",
        "content-type": "application/json",
        accept: "application/json, text/plain, */*",
        origin: "https://www.nomurafunds.com.tw",
        referer: "https://www.nomurafunds.com.tw/ETFWEB/"
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) {
      throw new Error(`野村官方 API ${path} HTTP ${response.status}`);
    }
    return response.json();
  });
}

async function fetchNomuraComposition(source) {
  const datePayload = await postNomura("Fund/GetFundTradeInfoDate", {
    Type: 1,
    Keyword: "",
    FundNo: source.etfSymbol,
    Date: taipeiDateKey()
  });

  if (datePayload?.StatusCode !== 0) {
    throw new Error(`${source.etfSymbol} 無法取得野村官方可用資料日。`);
  }

  const rawDates = [
    datePayload.Entries?.LatestDate,
    ...((datePayload.Entries?.AllDate ?? []).slice().reverse())
  ];
  const candidates = [...new Set(rawDates.map(normalizeDate).filter(Boolean))].slice(0, 7);
  if (!candidates.length) {
    throw new Error(`${source.etfSymbol} 野村官方 API 沒有可用資料日。`);
  }

  const failures = [];
  for (const date of candidates) {
    try {
      const payload = await postNomura("Fund/GetFundAssets", {
        FundID: source.etfSymbol,
        SearchDate: date
      });
      return parseNomuraFundAssetsPayload({
        payload,
        etfSymbol: source.etfSymbol,
        etfName: source.etfName,
        sourceName: source.sourceName,
        sourceUrl: source.sourceUrl
      });
    } catch (error) {
      failures.push(`${date}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  throw new Error(`${source.etfSymbol} 最近 ${candidates.length} 個官方資料日都沒有可用持股：${failures.join(" | ")}`);
}

async function loadPrevious() {
  try {
    return JSON.parse(await readFile(OUTPUT, "utf8"));
  } catch {
    return { generatedAt: new Date(0).toISOString(), sources: [], compositions: [], history: [] };
  }
}

async function sectorMap() {
  try {
    const cache = JSON.parse(await readFile(REVENUE, "utf8"));
    const map = new Map();
    for (const row of cache.rows ?? []) {
      if (row?.code && row?.industry && !map.has(String(row.code).toUpperCase())) {
        map.set(String(row.code).toUpperCase(), String(row.industry));
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

const previous = await loadPrevious();
const previousBySymbol = new Map((previous.compositions ?? []).map((item) => [item.etfSymbol, item]));
const sectors = await sectorMap();
// Verify exact Taiwan equity identity against the official cached universe;
// a source mismatch must never produce fake look-through coverage.
const officialQuoteCounts=new Map();
try{
 const cache=JSON.parse(await readFile("public/data/tw-quotes.json","utf8"));
 for(const quote of cache.quotes??[])officialQuoteCounts.set(quote.code,(officialQuoteCounts.get(quote.code)??0)+1);
}catch{/* Yuanta adapter will fail closed if identities cannot be verified. */}
const only=process.env.ETF_REFRESH_SYMBOLS?.split(",").map(s=>s.trim()).filter(Boolean);
const group=process.env.ETF_REFRESH_GROUP;
const selectedSources=selectEtfRefreshSources(SOURCES,only,group);
// Load both official company masters only if a verified expansion fund
// contains a ticker absent in the quote cache. One bounded attempt per run.
let listedStockMasterPromise;
function officialListedStockMaster(){
 return listedStockMasterPromise??=(async()=>{
  const endpoints=[
   "https://openapi.twse.com.tw/v1/opendata/t187ap03_L",
   "https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O"
  ];
  const rows=await Promise.all(endpoints.map(async url=>{
   const response=await fetch(url,{headers:{accept:"application/json"},signal:AbortSignal.timeout(15000)});
   if(!response.ok)throw Error("Official listed company master HTTP "+response.status);
   return response.json();
  }));
  return parseOfficialListedStockMaster(rows[0],rows[1],taipeiDateKey());
 })().catch(error=>{console.warn("Official listed company identity fallback unavailable:",error.message);return null;});
}
const selectedKeys=new Set(selectedSources.map(s=>s.etfSymbol));
const compositions = (previous.compositions??[]).filter(c=>!selectedKeys.has(c.etfSymbol));
const sources = (previous.sources??[]).filter(s=>!selectedKeys.has(s.symbol));

for (const source of selectedSources) {
  const fetchedAt = new Date().toISOString();
  try {
    let identityFallback;
    const rawComposition = source.adapter === "nomura_fund_assets"
      ? await fetchNomuraComposition(source)
      : source.adapter==="yuanta_ssr"
      ? parseYuantaStockComposition({html:await fetchHtml(source),...source})
      : source.adapter==="strict_domestic_html"
      ? parseStrictDomesticIssuer({html:await fetchHtml(source),...source})
      : parseIssuerComposition({ html: await fetchHtml(source), ...source });
    if(source.adapter==="yuanta_ssr"||source.group?.startsWith("expansion")){
      const needsMaster=source.group?.startsWith("expansion")&&rawComposition.constituents.some(row=>!officialQuoteCounts.has(row.symbol));
      const master=needsMaster?await officialListedStockMaster():null;
      if(rawComposition.constituents.some(row=>!verifiedDomesticStockIdentity(row,officialQuoteCounts,master,rawComposition.asOf)))throw Error("成份股無唯一官方台股身分，保留前次快取");
      if(master){
        const verified=rawComposition.constituents.filter(row=>!officialQuoteCounts.has(row.symbol)).map(row=>row.symbol);
        identityFallback={symbols:verified,asOf:master.dates,sourceUrls:["https://openapi.twse.com.tw/v1/opendata/t187ap03_L","https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O"]};
        console.log(source.etfSymbol,"official listed company identity-only fallback",verified.join(","),JSON.stringify(master.dates));
      }
    }
    const parsed = validateOfficialEtfAsOf(
      applySectorMap(rawComposition, sectors),
      taipeiDateKey(),
      previousBySymbol.get(source.etfSymbol)
    );
    compositions.push(parsed);
    sources.push({
      symbol: source.etfSymbol,
      name: source.etfName,
      sourceName: source.sourceName,
      sourceUrl: source.sourceUrl,
      fetchedAt,
      status: "ok",
      ...(identityFallback?{identityFallback}:{})
    });
    console.log(`${source.etfSymbol}: ${parsed.asOf}, ${parsed.constituents.length} stocks, ${parsed.constituents.reduce((sum, item) => sum + item.weightPct, 0).toFixed(2)}% stock weight`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const fallback = previousBySymbol.get(source.etfSymbol);
    if (fallback) compositions.push(fallback);
    sources.push({
      symbol: source.etfSymbol,
      name: source.etfName,
      sourceName: source.sourceName,
      sourceUrl: source.sourceUrl,
      fetchedAt,
      status: fallback ? "stale" : "error",
      error: message
    });
    console.warn(`::warning::${source.etfSymbol} ETF composition refresh failed: ${message}${fallback ? " — preserving prior cache" : ""}`);
  }
}

const history = mergeEtfCompositionHistory(
  [...(previous.history ?? []), ...(previous.compositions ?? [])],
  compositions
);

const payload = {
  generatedAt: new Date().toISOString(),
  sources,
  compositions,
  history
};

await writeFile(OUTPUT+".tmp", JSON.stringify(payload, null, 2) + "\n", "utf8");
await rename(OUTPUT+".tmp",OUTPUT);
console.log(`Wrote ${OUTPUT} with ${compositions.length} cached ETF compositions and ${history.length} retained snapshots; refreshed ${selectedSources.length} configured issuer endpoints.`);

