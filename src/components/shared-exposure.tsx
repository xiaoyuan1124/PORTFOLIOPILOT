"use client";
import {createContext,useContext,useEffect,useMemo,useState,type ReactNode} from "react";
import type {AppState,EtfComposition} from "@/lib/types";
import type {TwQuoteCache} from "@/lib/market-data";
import {researchQuotes} from "@/lib/research-data";
import {taipeiDate,validDate} from "@/lib/stock-decision";
import {selectEffectiveEtfCompositions} from "@/lib/etf-composition-catalog";
import {previewAdditionalEtfExposure} from "@/lib/global-etf-exposure-preview";
import {loadEtfDisclosures,type EtfDisclosureCache} from "./etf-global-disclosure";
type Preview=ReturnType<typeof previewAdditionalEtfExposure>;
type SharedExposure={asOf:string;compositions:EtfComposition[];preview:Preview|null;pending:boolean;error:string;retry:()=>void};
const Context=createContext<SharedExposure|null>(null);
export function useSharedExposure(){return useContext(Context);}
export function SharedExposureProvider({state,refreshKey,children}:{state:AppState;refreshKey:number;children:ReactNode}){
 const [attempt,setAttempt]=useState(0);
 const [today,setToday]=useState(taipeiDate);
 const [loaded,setLoaded]=useState<{disclosures:EtfDisclosureCache;quotes:TwQuoteCache;key:string}|null>(null);
 const [failure,setFailure]=useState("");
 const local=useMemo(()=>selectEffectiveEtfCompositions(state.etfCompositions,today),[state.etfCompositions,today]);
 const missing=useMemo(()=>{const known=new Set(local.map(c=>c.etfMarket+":"+c.etfSymbol.trim().toUpperCase()));return [...new Set(state.holdings.filter(h=>h.market==="TW"&&h.type==="etf"&&h.quantity>0&&!known.has("TW:"+h.symbol.trim().toUpperCase())).map(h=>h.symbol.trim().toUpperCase()))].sort().join(",");},[state.holdings,local]);
 const key=missing+"|"+refreshKey+"|"+attempt+"|"+today;
 useEffect(()=>{
  const tick=()=>setToday(taipeiDate());
  const timer=window.setInterval(tick,60_000);
  document.addEventListener("visibilitychange",tick);
  window.addEventListener("focus",tick);
  return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",tick);window.removeEventListener("focus",tick);};
 },[]);
 useEffect(()=>{
  if(!missing)return;
  let active=true;
  void Promise.all([loadEtfDisclosures(refreshKey>0||attempt>0),researchQuotes(refreshKey>0||attempt>0)]).then(([disclosures,quotes])=>{
   if(active){setLoaded({disclosures,quotes,key});setFailure("");}
  },()=>{if(active){setLoaded(null);setFailure(key);}});
  return()=>{active=false;};
 },[missing,key,refreshKey,attempt]);
 const pending=Boolean(missing)&&loaded?.key!==key&&failure!==key;
 const error=missing&&failure===key?"官方成分或台股識別載入失敗，使用原有本機成分。":missing&&loaded?.key===key&&(loaded.quotes.offlineFallback||loaded.disclosures.offlineFallback)?"離線官方揭露或台股識別資料，暫不納入補充成分。":"";
 const preview=useMemo(()=>{
  if(!missing||!loaded||loaded.key!==key||loaded.quotes.offlineFallback||loaded.disclosures.offlineFallback)return null;
  const identities=loaded.quotes.quotes.filter(q=>validDate(q.date)&&q.date<=today&&q.close>0);
  return previewAdditionalEtfExposure(state,loaded.disclosures.history,loaded.disclosures.sources,identities,today);
 },[loaded,key,missing,state,today]);
 const compositions=useMemo(()=>preview?.supplemental.length?selectEffectiveEtfCompositions([...local,...preview.supplemental],today):local,[local,preview,today]);
 return <Context.Provider value={{asOf:today,compositions,preview,pending,error,retry:()=>setAttempt(n=>n+1)}}>{children}</Context.Provider>;
}
export function SharedExposureNote(){
 const shared=useSharedExposure();
 if(!shared)return null;
 if(shared.pending)return <p className="text-xs pp-readable-muted" role="status">正在核對補充 ETF 成分，目前先顯示本機結果。</p>;
 if(shared.error)return <p className="text-xs pp-readable-muted" role="status">{shared.error}</p>;
 if(!shared.preview?.funds.length){
  if(shared.preview?.skipped.length)return <p className="text-xs pp-readable-muted" role="status">尚未納入補充成分：{shared.preview.skipped.map(f=>f.symbol+"（"+f.reason+"）").join("、")}。保留原有本機結果。</p>;
  return null;
 }
 return <p className="text-xs pp-readable-muted" data-testid="shared-exposure-note">已納入 {shared.preview.funds.map(f=>f.symbol+"（"+f.asOf+"）").join("、")} 的配對成分（台股{shared.preview.funds.some(f=>f.reviewedUsWeightPct>0)?"與當期 SEC 普通股申報佐證美股":""}）；未核對權重保留未解析，僅供目前曝險估算，不寫入本機。補充快照超過七天停用。{shared.preview.skipped.length>0?" 另有 "+shared.preview.skipped.length+" 檔未補算。":""}</p>;
}
