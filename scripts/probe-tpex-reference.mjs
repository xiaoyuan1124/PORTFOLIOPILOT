// Read-only probe: do not publish or certify historical completeness.
// Run with node scripts/probe-tpex-reference.mjs.
import { parseTpexReferenceCsv,TPEX_REFERENCE_SOURCE } from "./lib/tpex-reference-data.mjs";
const response = await fetch(TPEX_REFERENCE_SOURCE.url,{signal:AbortSignal.timeout(15000),headers:{accept:"text/csv,application/octet-stream,*/*"}});
if (!response.ok) throw new Error("TPEx reference download HTTP "+response.status);
if (!response.url.startsWith("https://www.tpex.org.tw/")) throw new Error("Unexpected reference redirect");
const bytes=await response.arrayBuffer();
if(bytes.byteLength>5_000_000)throw new Error("Unexpected reference snapshot size");
let result;
try { result=parseTpexReferenceCsv(new TextDecoder("utf-8",{fatal:true}).decode(bytes)); }
catch(first) {
  try { result=parseTpexReferenceCsv(new TextDecoder("big5",{fatal:true}).decode(bytes)); }
  catch { throw first; }
}
console.log(JSON.stringify({source:result.source,scope:result.scope,verifiedComplete:result.verifiedComplete,events:result.events.length,dates:[...new Set(result.events.map(e=>e.effectiveDate))]},null,2));
