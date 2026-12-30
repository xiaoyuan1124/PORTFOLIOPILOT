"use client";
import {useState} from "react";
import {filterEtfDirectory,type EtfDirectoryFilter} from "@/lib/etf-research-presentation";
import {issuerObservationFor} from "@/lib/issuer-etf-observations";
import {taipeiDate} from "@/lib/stock-decision";
import type {Holding} from "@/lib/types";
import {holdingCost,type EtfDirectoryEntry} from "@/lib/research-priority";
import type {TwVenue} from "@/lib/research-holdings";
export function ResearchCost({holdings,symbol,market,venue,identities,close}:{holdings:readonly Holding[];symbol:string;market:"TW"|"US";venue?:TwVenue;identities?:readonly {market:TwVenue;code:string}[];close?:number|null}){
 const cost=market==="TW"&&!venue?null:holdingCost(holdings,symbol,market,venue,identities);
 if(!cost)return null;
 const format=(v:number|null)=>v===null?"—":v.toLocaleString("zh-TW",{maximumFractionDigits:4});
 const gain=cost.averageCost!==null&&cost.averageCost>0&&typeof close==="number"&&Number.isFinite(close)&&cost.currency===(market==="TW"?"TWD":"USD")?(close/cost.averageCost-1)*100:null;
 return <div className="grid grid-cols-3 gap-2 rounded-xl border border-current/15 p-2 text-xs" data-testid="research-holding-cost"><div><span>持有均價</span><strong className="block tabular-nums">{cost.currency??""} {format(cost.averageCost)}</strong></div><div><span>持股數量</span><strong className="block tabular-nums">{format(cost.quantity)}</strong></div><div><span>未實現價格報酬</span><strong className="block tabular-nums">{gain===null?"—":gain.toFixed(2)+"%"}</strong></div><p className="col-span-3 opacity-65">依本機各帳戶股數加權；未計賣出費用、股息或匯率。</p></div>;
}
export function EtfDirectorySelect({entries,value,onChange}:{entries:EtfDirectoryEntry[];value:string;onChange:(key:string)=>void}){
 const [query,setQuery]=useState("");
 const [filter,setFilter]=useState<EtfDirectoryFilter>("all");
 const {matches,options}=filterEtfDirectory(entries,query,value,filter);
 const observation=(x:EtfDirectoryEntry)=>!x.ambiguous?issuerObservationFor(x.key,taipeiDate()):null;
 const supported=options.filter(x=>!x.ambiguous&&(x.hasComposition||x.disclosureKind));
 const partial=options.filter(x=>!x.ambiguous&&!x.hasComposition&&!x.disclosureKind&&observation(x));
 const other=options.filter(x=>x.ambiguous||(!x.hasComposition&&!x.disclosureKind&&!observation(x)));
 const option=(x:EtfDirectoryEntry)=><option key={x.key} value={x.key}>{x.symbol} {x.name}{x.ambiguous?"・市場衝突":""}{x.held?"・持有":x.watched?"・自選":""}{x.hasComposition?"・成分分析":x.disclosureKind==="assets"?"・官方股票揭露":x.disclosureKind==="pcf"?"・PCF 揭露":observation(x)?.kind==="partial_assets"?"・部分持股":observation(x)?.kind==="rebalance_reference"?"・定審參考":"・僅行情／待接成分"}</option>;
 return <div className="space-y-2 min-w-0" data-testid="etf-directory-search">
  <label className="block text-xs">搜尋 ETF<input className="field mt-1 w-full min-w-0" type="search" aria-label="搜尋 ETF 目錄" placeholder="輸入代號或基金名稱" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <label className="block text-xs">資料與追蹤篩選<select className="field mt-1" value={filter} onChange={e=>setFilter(e.target.value as EtfDirectoryFilter)}><option value="all">全部 ETF</option><option value="held">我持有的 ETF</option><option value="watched">已加入自選</option><option value="verified">有成分或官方揭露</option><option value="unverified">尚無完整可分析來源</option></select></label>
  {(query.trim()||filter!=="all")&&<p className="text-xs pp-readable-muted" role="status">符合 {matches.length} 檔；保留目前選取標的。</p>}
  <label className="block text-xs">選擇 ETF（含未持有）<select aria-label="選擇 ETF" className="field mt-1 w-full min-w-0" value={value} onChange={e=>{onChange(e.target.value);setQuery("");}}><option value="">請選擇 ETF</option>{supported.length>0&&<optgroup label={`有成分或官方股票揭露（${supported.length}）`}>{supported.map(option)}</optgroup>}{partial.length>0&&<optgroup label={`部分持股或定審參考（${partial.length}）`}>{partial.map(option)}</optgroup>}{other.length>0&&<optgroup label={`僅行情或待接資料（${other.length}）`}>{other.map(option)}</optgroup>}</select></label>
 </div>;
}
