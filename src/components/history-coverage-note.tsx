"use client";
import {useMemo} from "react";
import type {TwPriceHistorySeries} from "@/lib/price-history-data";
import {historyCoverage} from "@/lib/history-coverage";
export function HistoryCoverageNote({history}:{history:TwPriceHistorySeries}){
 const c=useMemo(()=>historyCoverage(history),[history]);
 return <details className="rounded-lg border border-current/10 px-3" data-testid="history-coverage-note"><summary className="flex min-h-11 cursor-pointer items-center text-xs font-medium">歷史資料完整度 · {c.candles}/{c.points} 日完整 K 線</summary><div className="space-y-1 pb-3 text-xs pp-readable-muted"><p>此標的：{c.first??"—"} 至 {c.last??"—"}</p><p>收盤價 {c.points} 筆、完整開高低收量 {c.candles} 筆、僅收盤 {c.closeOnly} 筆。</p>{c.missingSessions!==null&&<p>觀測期間有 {c.missingSessions} 個大盤交易日未有該標的資料（可能停牌或資料缺漏）。</p>}{c.yearWarmup>0&&<p>240 日均線尚缺至少 {c.yearWarmup} 筆收盤價。</p>}<p>資料為未還原日行情，缺值不以假 K 線填補；OBV、PVT 遇缺量會重新建立分段基準。</p></div></details>;
}
