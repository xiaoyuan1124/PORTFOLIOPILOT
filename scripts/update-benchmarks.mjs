import { mkdir, writeFile, readFile, rename } from "node:fs/promises";
import {
  parseTwseBenchmarkJsonText,
  parseTwseTaiexPrice,
  parseTwseTaiexTotalReturn,
  retryTransientTwseRequest,
  rollingMonthStarts,
  mergeBenchmarkMonth,
  twseMonthUrl,
  twsePriceMonthUrl
} from "./lib/benchmark-data.mjs";

const REQUEST_DELAY_MS = 140;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJsonWithRetry(url, label) {
  return retryTransientTwseRequest(
    async () => {
      const response = await fetch(url, {
        headers: {
          "user-agent": "Mozilla/5.0 PortfolioPilot/0.82 (+https://github.com/xiaoyuan1124/PORTFOLIOPILOT)",
          accept: "application/json,text/plain,*/*"
        },
        signal: AbortSignal.timeout(30_000)
      });

      if (!response.ok) {
        const error = new Error(`${label} request failed: ${response.status} (${url})`);
        error.status = response.status;
        throw error;
      }

      return parseTwseBenchmarkJsonText(await response.text(), label);
    },
    {
      attempts: 4,
      baseDelayMs: 1000,
      onRetry: ({ nextAttempt, delayMs, error }) => {
        console.warn(
          `Transient TWSE benchmark failure; retrying attempt ${nextAttempt}/4 in ${delayMs}ms: ${error?.message ?? error}`
        );
      }
    }
  );
}

async function fetchTotalReturnMonth(monthStart, allowEmpty = false) {
  const url = twseMonthUrl(monthStart);
  const payload = await fetchJsonWithRetry(url, "TWSE MFI94U");
  const rows = parseTwseTaiexTotalReturn(payload);
  if (!rows.length && !allowEmpty) throw new Error(`TWSE MFI94U returned no valid rows for ${monthStart}`);
  return { url, rows };
}

async function fetchPriceMonth(monthStart, allowEmpty = false) {
  const url = twsePriceMonthUrl(monthStart);
  const payload = await fetchJsonWithRetry(url, "TWSE FMTQIK");
  const rows = parseTwseTaiexPrice(payload);
  if (!rows.length && !allowEmpty) throw new Error(`TWSE FMTQIK returned no valid rows for ${monthStart}`);
  return { url, rows };
}

async function main() {
  const generatedAt = new Date().toISOString();
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Taipei",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const now=new Date(today+"T12:00:00Z");
  let previous=null;try{previous=JSON.parse(await readFile("public/data/tw-benchmarks.json","utf8"));}catch(e){if(e.code!=="ENOENT")throw e;}
  const oldTotal=previous?.benchmarks?.find(b=>b.id==="TWSE:TAIEX-TR"),oldPrice=previous?.benchmarks?.find(b=>b.id==="TWSE:TAIEX-PRICE");
  const incremental=process.env.BENCHMARK_FULL_REFRESH!=="1"&&oldTotal?.points?.length>=300&&oldPrice?.points?.length>=300;
  const months=rollingMonthStarts(now,incremental?2:24);
  let totalReturnPoints=incremental?mergeBenchmarkMonth(oldTotal.points,[],months[0],today):[];
  let pricePoints=incremental?mergeBenchmarkMonth(oldPrice.points,[],months[0],today):[];
  const monthlySources=incremental?[...(previous.requests??[])]:[];
  let accepted=0,totalAccepted=0,priceAccepted=0;

  // Newest month first; an unavailable older month cannot block a verified close.
  for(const monthStart of [...months].reverse()){
    const allowEmpty=monthStart===months.at(-1);
    const results=await Promise.allSettled([fetchTotalReturnMonth(monthStart,allowEmpty),fetchPriceMonth(monthStart,allowEmpty)]);
    for(let i=0;i<results.length;i++){
      const result=results[i];
      if(result.status==="rejected"){if(!incremental)throw result.reason;console.warn("Benchmark month retained",monthStart,i,String(result.reason));continue;}
      if(!result.value.rows.length)continue;
      try{
        if(i===0){totalReturnPoints=mergeBenchmarkMonth(totalReturnPoints,result.value.rows,monthStart,today);totalAccepted++;}
        else{pricePoints=mergeBenchmarkMonth(pricePoints,result.value.rows,monthStart,today);priceAccepted++;}
        monthlySources.push({month:monthStart.slice(0,7),url:result.value.url});accepted++;
      }catch(e){if(!incremental)throw e;console.warn("Rejected benchmark month",monthStart,String(e));}
    }
    await sleep(REQUEST_DELAY_MS);
  }
  if(!accepted)throw Error("No verified benchmark month response; keep existing cache");
  const sortedTotalReturn=totalReturnPoints,sortedPrice=pricePoints;
  if(incremental&&JSON.stringify(sortedTotalReturn)===JSON.stringify(oldTotal.points)&&JSON.stringify(sortedPrice)===JSON.stringify(oldPrice.points)){console.log("No benchmark changes; verified through",oldPrice.asOf);return;}
  if (sortedTotalReturn.length < 300) {
    throw new Error(`Refusing suspiciously small TAIEX Total Return benchmark set: ${sortedTotalReturn.length} rows`);
  }
  if (sortedPrice.length < 300) {
    throw new Error(`Refusing suspiciously small TAIEX Price benchmark set: ${sortedPrice.length} rows`);
  }

  const payload = {
    generatedAt,
    benchmarks: [{
      id: "TWSE:TAIEX-TR",
      symbol: "TAIEX-TR",
      name: "發行量加權股價報酬指數",
      market: "TW",
      currency: "TWD",
      returnType: "total_return",
      provider: "TWSE",
      sourceName: "TWSE MFI94U",
      sourceUrl: "https://www.twse.com.tw/zh/indices/taiex/mfi94u.html",
      sourceUrlTemplate: "https://www.twse.com.tw/indicesReport/MFI94U?response=json&date=YYYYMM01",
      fetchedAt: totalAccepted?generatedAt:oldTotal?.fetchedAt??generatedAt,
      asOf: sortedTotalReturn.at(-1)?.date ?? "",
      points: sortedTotalReturn
    }, {
      id: "TWSE:TAIEX-PRICE",
      symbol: "TAIEX",
      name: "發行量加權股價指數",
      market: "TW",
      currency: "TWD",
      returnType: "price_return",
      provider: "TWSE",
      sourceName: "TWSE FMTQIK",
      sourceUrl: "https://www.twse.com.tw/exchangeReport/FMTQIK?response=html",
      sourceUrlTemplate: "https://www.twse.com.tw/rwd/zh/afterTrading/FMTQIK?date=YYYYMM01&response=json",
      fetchedAt: priceAccepted?generatedAt:oldPrice?.fetchedAt??generatedAt,
      asOf: sortedPrice.at(-1)?.date ?? "",
      points: sortedPrice
    }],
    requests: [...new Map(monthlySources.map(r=>[r.url,r])).values()]
  };

  await mkdir("public/data", { recursive: true });
  await writeFile("public/data/tw-benchmarks.json.tmp", `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await rename("public/data/tw-benchmarks.json.tmp","public/data/tw-benchmarks.json");
  console.log(`Wrote TAIEX benchmarks: total-return ${sortedTotalReturn.length} points and price-index ${sortedPrice.length} points through ${sortedPrice.at(-1)?.date}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
