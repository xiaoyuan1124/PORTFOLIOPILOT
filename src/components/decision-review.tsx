"use client";
import {useMemo,useState} from "react";
import type {AppState} from "@/lib/types";
import {localDateKey} from "@/lib/calc";
import {buildDecisionReview} from "@/lib/decision-review";
import {money} from "@/lib/utils";
import {Card,CardContent} from "./ui";
export function DecisionReview({state}:{state:AppState}){
 const [open,setOpen]=useState(false),[period,setPeriod]=useState("all"),[more,setMore]=useState(false);
 const today=localDateKey(),from=period==="year"?today.slice(0,4)+"-01-01":null;
 const report=useMemo(()=>open?buildDecisionReview(state,today,from):null,[open,state,today,from]);
 if(!state.activities.some(a=>a.type==="sell"))return null;
 const fmt=(v:number|null)=>v===null?"—":v.toFixed(2);
 return <Card><CardContent><section data-testid="decision-review">
 <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} className="flex w-full min-h-11 justify-between items-center gap-2 text-left font-semibold"><span>投資決策回顧</span><span className="text-xs pp-readable-muted">{open?"收起":"展開"}</span></button>
 {report&&<div className="space-y-3 pt-2 text-sm">
 <label className="block text-xs">統計期間<select aria-label="決策回顧期間" value={period} onChange={e=>{setPeriod(e.target.value);setMore(false);}} className="block w-full min-h-11 rounded-lg border border-current/20 bg-transparent px-2"><option value="all">全部紀錄</option><option value="year">今年</option></select></label>
 <p className="text-xs pp-readable-muted">逐筆賣出統計，不是完整交易輪次或整體報酬率；平均成本法、已含連動成交費稅，美元以賣出紀錄匯率換算。排除未核對及異常成交，不推算持有天數。</p>
 <p className="text-xs">納入 {report.sales.length} 筆 · 排除 {report.excluded} 筆（未連動 {report.ledgerOnly}、異常或未來 {report.invalid}）</p>
 {report.sales.length?<><div className="grid grid-cols-2 gap-2">
 {[[ "賣出勝率",report.winRate===null?"—":fmt(report.winRate)+"%"],["盈虧比",fmt(report.payoff)],["已實現淨損益",report.net===null?"—":money(report.net)],["獲利因子",fmt(report.profitFactor)]].map(([label,value])=><div key={label} className="mini-metric"><span>{label}</span><strong className="break-all tabular-nums">{value}</strong></div>)}
 </div>
 <p>獲利 {report.wins} · 虧損 {report.losses} · 打平 {report.flat}；有較早同標的筆記 {report.notesMatched} 筆</p>
 <p className="text-xs pp-readable-muted">筆記只按代號與較早日期提供參考，不代表已確認交易動機；跨市場同代號不自動配對。</p>
 {report.sales.slice(0,more?report.sales.length:5).map(s=><div key={s.id} className="space-y-1 rounded-lg border border-current/10 p-2"><p className="font-semibold break-words">{s.date} · {s.market}:{s.symbol} {s.name}</p><p className="tabular-nums">已實現 {money(s.pnlTwd)} · 成本報酬 {s.returnPct.toFixed(2)}%</p>{s.notes.length?<details><summary className="min-h-11 flex items-center cursor-pointer text-xs">較早同標的筆記（{s.notes.length}）</summary>{s.notes.map(n=><p key={n.id} className="text-xs break-words">{n.date} · {n.title}</p>)}</details>:<p className="text-xs pp-readable-muted">無可安全配對的較早筆記</p>}</div>)}
 {report.sales.length>5&&<button type="button" className="min-h-11 underline text-xs" onClick={()=>setMore(v=>!v)}>{more?"收起":"查看其餘 "+(report.sales.length-5)+" 筆"}</button>}
 </>:<p role="status">沒有可核對的賣出績效；不把缺少資料當成零報酬。</p>}
 </div>}
 </section></CardContent></Card>;
}
