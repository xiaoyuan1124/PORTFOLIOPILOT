"use client";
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
 const supported=entries.filter(x=>!x.ambiguous&&(x.hasComposition||x.disclosureKind)),other=entries.filter(x=>x.ambiguous||(!x.hasComposition&&!x.disclosureKind));
 const option=(x:EtfDirectoryEntry)=><option key={x.key} value={x.key}>{x.symbol} {x.name}{x.ambiguous?"・市場衝突":""}{x.held?"・持有":x.watched?"・自選":""}{x.hasComposition?"・成分分析":x.disclosureScope?"・部分股票揭露":x.disclosureKind==="assets"?"・官方股票揭露":x.disclosureKind==="pcf"?"・PCF 揭露":"・僅行情／待接成分"}</option>;
 return <label className="block text-xs">選擇 ETF（含未持有）<select aria-label="選擇 ETF" className="field mt-1 w-full min-w-0" value={value} onChange={e=>onChange(e.target.value)}><option value="">請選擇 ETF</option>{supported.length>0&&<optgroup label={`有成分或官方股票揭露（${supported.length}）`}>{supported.map(option)}</optgroup>}{other.length>0&&<optgroup label={`僅行情或待接資料（${other.length}）`}>{other.map(option)}</optgroup>}</select></label>;
}
