"use client";
import {ChevronLeft,ChevronRight} from "lucide-react";
import type {NetWorthSnapshot} from "@/lib/types";
import {exactMoney,formatAxis} from "@/lib/chart-scale";
import {navSelectionIndex,navSnapshotLabel,type NavPoint} from "@/lib/nav-selection";
export function NavSelection({points,date,onSelect,snapshots,step}:{points:readonly NavPoint[];date:string|null;onSelect:(date:string|null)=>void;snapshots:readonly NetWorthSnapshot[];step:number}){
 const index=navSelectionIndex(points,date),point=points[index];
 if(!point)return null;
 const label=navSnapshotLabel(snapshots.find(s=>s.date===point.date));
 const move=(next:number)=>{const p=points[next];if(p)onSelect(p.date);};
 return <div className="min-w-0 space-y-1 rounded-xl border border-current/10 px-2.5 py-2 text-xs" data-testid="asset-selected-value">
  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
   <span className="pp-readable-muted tabular-nums" data-testid="nav-selected-date">資產日期 {point.date}</span>
   <strong className="pp-financial-value text-base" data-testid="nav-selected-amount">{exactMoney(point.value)}</strong>
  </div>
  <p className="pp-readable-muted">{label||"已保存快照"} · 刻度 {formatAxis(step,step)} 元</p>
  {points.length>1&&<div className="flex min-w-0 items-center gap-1">
   <button type="button" aria-label="上一筆資產日期" disabled={index===0} onClick={()=>move(index-1)} className="grid size-11 shrink-0 place-items-center rounded-lg border border-current/15 disabled:opacity-40"><ChevronLeft size={17}/></button>
   <input aria-label="查看資產日期" aria-valuetext={point.date+" "+exactMoney(point.value)} type="range" className="min-h-11 min-w-0 flex-1 accent-[#54836c]" min={0} max={points.length-1} value={index} onChange={e=>move(Number(e.target.value))}/>
   <button type="button" aria-label="下一筆資產日期" disabled={index===points.length-1} onClick={()=>move(index+1)} className="grid size-11 shrink-0 place-items-center rounded-lg border border-current/15 disabled:opacity-40"><ChevronRight size={17}/></button>
  </div>}
 </div>;
}
