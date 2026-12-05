"use client";
import {useState} from "react";
import type {Holding} from "@/lib/types";
import {holdingCost,filterEtfDirectory,type EtfDirectoryEntry,type EtfDirectoryFilter} from "@/lib/research-priority";
import type {TwVenue} from "@/lib/research-holdings";
export function ResearchCost({holdings,symbol,market,venue,identities,close}:{holdings:readonly Holding[];symbol:string;market:"TW"|"US";venue?:TwVenue;identities?:readonly {market:TwVenue;code:string}[];close?:number|null}){
 const cost=market==="TW"&&!venue?null:holdingCost(holdings,symbol,market,venue,identities);
 if(!cost)return null;
 const format=(v:number|null)=>v===null?"—":v.toLocaleString("zh-TW",{maximumFractionDigits:4});
 const gain=cost.averageCost!==null&&cost.averageCost>0&&typeof close==="number"&&Number.isFinite(close)&&cost.currency===(market==="TW"?"TWD":"USD")?(close/cost.averageCost-1)*100:null;
 return <div className="grid grid-cols-3 gap-2 rounded-xl border border-current/15 p-2 text-xs" data-testid="research-holding-cost"><div><span>持有均價</span><strong className="block tabular-nums">{cost.currency??""} {format(cost.averageCost)}</strong></div><div><span>持股數量</span><strong className="block tabular-nums">{format(cost.quantity)}</strong></div><div><span>未實現價格報酬</span><strong className="block tabular-nums">{gain===null?"—":gain.toFixed(2)+"%"}</strong></div><p className="col-span-3 opacity-65">依本機各帳戶股數加權；未計賣出費用、股息或匯率。</p></div>;
}
export function EtfDirectorySelect({entries,value,onChange}:{entries:EtfDirectoryEntry[];value:string;onChange:(key:string)=>void}){
 const [query,setQuery]=useState(""),[filter,setFilter]=useState<EtfDirectoryFilter>("all");
 const filtered=filterEtfDirectory(entries,query,filter);
 const supported=filtered.filter(x=>!x.ambiguous&&(x.hasComposition||x.disclosureKind)),other=filtered.filter(x=>x.ambiguous||(!x.hasComposition&&!x.disclosureKind));
 const pinned=entries.find(x=>x.key===value&&!filtered.some(y=>y.key===value));
 const option=(x:EtfDirectoryEntry)=><option key={x.key} value={x.key}>{x.symbol} {x.name}{x.ambiguous?"・市場衝突":""}{x.held?"・持有":x.watched?"・自選":""}{x.hasComposition?"・成分分析":x.disclosureKind==="assets"?"・官方股票揭露":x.disclosureKind==="pcf"?"・PCF 揭露":"・僅行情／待接成分"}</option>;
 return <div className="space-y-2" data-testid="etf-directory-filter"><label className="block text-xs">搜尋 ETF<input aria-label="搜尋 ETF 目錄" className="field mt-1 w-full" value={query} onChange={e=>setQuery(e.target.value)} placeholder="代號、名稱或市場"/></label><div role="group" aria-label="ETF 資料篩選" className="grid grid-cols-2 gap-1 sm:grid-cols-4">{([["all","全部"],["available","有成分／揭露"],["held","已持有"],["missing","待接成分"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={filter===id} className={"min-h-11 rounded-lg border border-current/10 px-1 text-xs "+(filter===id?"bg-black/8 dark:bg-white/12 font-semibold":"pp-readable-muted")} onClick={()=>setFilter(id)}>{label}</button>)}</div><p className="text-xs pp-readable-muted" role="status">符合 {filtered.length} / {entries.length} 檔{pinned?"；保留目前查看標的":""}</p><label className="block text-xs">選擇 ETF（含未持有）<select aria-label="選擇 ETF" className="field mt-1 w-full min-w-0" value={value} onChange={e=>onChange(e.target.value)}><option value="">請選擇 ETF</option>{pinned&&<optgroup label="目前查看（不符合篩選）">{option(pinned)}</optgroup>}{supported.length>0&&<optgroup label={"有成分或官方股票揭露（"+supported.length+"）"}>{supported.map(option)}</optgroup>}{other.length>0&&<optgroup label={"僅行情或待接資料（"+other.length+"）"}>{other.map(option)}</optgroup>}</select></label>{!filtered.length&&<p className="text-xs pp-readable-muted">沒有符合的 ETF，請調整關鍵字或篩選。</p>}</div>;
}
