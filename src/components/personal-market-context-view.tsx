"use client";

import {useState} from "react";
import {Activity,ChartNoAxesCombined} from "lucide-react";
import {Badge,GhostButton} from "./ui";
import {QUADRANT_LABELS,TREND_LABELS,type PersonalMarketContext} from "@/lib/personal-market-context";
import {rotationPreference} from "@/lib/personal-opportunity";
import type {PersonalStrategy} from "@/lib/personal-strategy-schema";

const number=(n:number)=>n.toLocaleString("zh-TW",{maximumFractionDigits:2});
const signed=(n:number|null,suffix="%")=>n===null?"—":(n>0?"+":"")+n.toFixed(2)+suffix;

export function PersonalMarketContextView({context,strategy,industry,onIndustry}:{context:PersonalMarketContext;strategy:PersonalStrategy;industry:string;onIndustry:(value:string)=>void}){
 const {market,sectors}=context;
 const [period,setPeriod]=useState<5|20>(5);
 const sorted=sectors.status==="available"?[...sectors.rows].sort((a,b)=>rotationPreference(a.quadrant,strategy.objective)-rotationPreference(b.quadrant,strategy.objective)||(b.momentum??-Infinity)-(a.momentum??-Infinity)||a.industry.localeCompare(b.industry,"zh-Hant")):[];
 return <section className="rounded-xl border border-current/15 p-3 space-y-3 min-w-0" data-testid="personal-market-context">
  <div className="flex items-center justify-between gap-2"><div className="flex items-center gap-2"><Activity size={17}/><h4 className="text-sm font-semibold">共同截點 · 市場環境</h4></div><span className="text-xs pp-readable-muted">{market.asOf}</span></div>
  {market.status==="unavailable"?<p className="text-xs pp-readable-muted"><Badge tone="warn">資料不足</Badge> {market.reason}</p>:<>
   <div className="flex flex-wrap items-center gap-2"><Badge tone={market.regime==="bullish"?"good":market.regime==="bearish"?"warn":"neutral"}>{TREND_LABELS[market.regime]}</Badge><span className="text-sm font-semibold">加權指數 {number(market.close)}</span></div>
   <div className="grid grid-cols-3 gap-2 text-xs">{([["20日報酬",signed(market.return20)],["60日報酬",signed(market.return60)],["120日高點回撤",number(market.drawdown120)+"%"]] as const).map(([label,v])=><div key={label} className="min-w-0"><p className="pp-readable-muted">{label}</p><strong>{v}</strong></div>)}</div>
   <details className="text-xs"><summary className="min-h-11 flex cursor-pointer items-center font-medium">查看均線與來源</summary><div className="grid grid-cols-3 gap-2">{([["MA20",market.ma20],["MA60",market.ma60],["MA120",market.ma120]] as const).map(([name,n])=><div key={name}><p className="pp-readable-muted">{name}</p><strong>{number(n)}</strong></div>)}</div><p className="mt-2 pp-readable-muted">收盤 &gt; MA20 &gt; MA60 &gt; MA120 為多頭；反向嚴格排列為空頭，其餘混合。價格指數，非含息報酬。</p><a href={market.sourceUrl} className="underline" target="_blank" rel="noreferrer">證交所官方指數來源</a></details>
  </>}
  <div className="border-t border-current/10 pt-3 space-y-2"><div className="flex items-center gap-2"><ChartNoAxesCombined size={17}/><h4 className="text-sm font-semibold">產業輪動與法人動向</h4></div>
   {sectors.status==="unavailable"?<p className="text-xs pp-readable-muted"><Badge tone="warn">未對齊</Badge> {sectors.reason}</p>:<>
    <p className="text-xs pp-readable-muted">{sectors.rows.length} 個可核對產業 · 分類 {sectors.classificationPeriod} · 法人資料 {sectors.archiveAsOf??"未對齊"}。另 {sectors.excludedRows} 個未符合覆蓋或一致性門檻。</p>
    <div className="grid grid-cols-4 gap-1 text-center text-xs">{(["leading","improving","weakening","lagging"] as const).map(q=><div className="rounded-lg border border-current/10 p-1.5 min-w-0" key={q}><p className="pp-readable-muted">{QUADRANT_LABELS[q]}</p><strong className="text-base">{sectors.rows.filter(r=>r.quadrant===q).length}</strong></div>)}</div>
    <details className="space-y-2"><summary className="cursor-pointer min-h-11 flex items-center font-medium text-sm">展開產業清單與法人明細</summary>
     <p className="text-xs pp-readable-muted">20日超額為個股20日價格報酬中位數減大盤報酬（百分點）；動能為近5日與前5日超額的變化。均為未還原價格，不等於可交易產業指數。</p>
     <div className="flex flex-wrap gap-2 items-center"><span className="text-xs">法人股數比</span>{([5,20] as const).map(n=><button type="button" className={"min-h-11 rounded border border-current/15 px-3 text-xs "+(period===n?"font-semibold bg-current/5":"")} key={n} aria-pressed={period===n} onClick={()=>setPeriod(n)}>{n}日</button>)}</div>
     <p className="text-xs pp-readable-muted">外資／投信淨買超股數 ÷ 成交股數的產業中位數，至少5家且覆蓋60%。不是淨流入金額或資金流向證明；分類不是資安、機器人等跨產業主題。</p>
     <div className="space-y-1">{sorted.map(r=>{const f=period===5?r.flow5:r.flow20;return <button key={r.industry} type="button" aria-pressed={industry===r.industry} onClick={()=>onIndustry(industry===r.industry?"":r.industry)} className="w-full min-w-0 rounded-lg border border-current/10 p-2 text-left text-xs space-y-1"><div className="flex flex-wrap items-center justify-between gap-1"><strong>{r.industry}</strong><Badge tone={r.quadrant==="leading"||r.quadrant==="improving"?"good":"neutral"}>{r.quadrant?QUADRANT_LABELS[r.quadrant]:"—"}</Badge></div><p>20日超額 {signed(r.relative20," pp")} · 動能 {signed(r.momentum," pp")}</p><p>外資 {signed(f.foreignPct)} · 投信 {signed(f.trustPct)}</p><p className="pp-readable-muted">價格 {r.sample}/{r.universe} · 法人 {f.sample}/{r.universe} · 點選篩選候選</p></button>;})}</div>
     {industry&&<GhostButton className="w-full" onClick={()=>onIndustry("")}>清除產業篩選</GhostButton>}
    </details>
   </>}
  </div>
 </section>;
}
