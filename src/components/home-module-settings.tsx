"use client";
import {ArrowUp,ArrowDown,RotateCcw} from "lucide-react";
import {DEFAULT_HOME,HOME_MODULE_LABELS,moveHomeModule,toggleHomeModule,type HomePreferences} from "@/lib/home-modules";
export function HomeModuleSettings({prefs,onChange}:{prefs:HomePreferences;onChange:(prefs:HomePreferences)=>void}){
 return <details className="rounded-xl border border-current/15 px-3" data-testid="home-module-settings"><summary className="min-h-11 flex items-center cursor-pointer font-semibold">首頁模組與排序</summary>
  <div className="pb-3"><p className="mb-2 text-xs pp-readable-muted">兩種版型共用；總資產固定在首頁，完整持倉與交易請至資產頁。風險與資料狀態不可隱藏。</p>
  <div role="group" aria-label="首頁模組" className="divide-y divide-current/10">{prefs.order.map((id,index)=><div key={id} className="flex items-center gap-1 py-2"><label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm"><input type="checkbox" checked={!prefs.hidden.includes(id)} disabled={id==="priority"} onChange={()=>onChange(toggleHomeModule(prefs,id))}/><span>{HOME_MODULE_LABELS[id]}{id==="priority"&&<span className="block text-xs opacity-90">必須顯示</span>}</span></label><button type="button" aria-label={"上移 "+HOME_MODULE_LABELS[id]} disabled={index===0} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-current/15 disabled:opacity-35" onClick={()=>onChange(moveHomeModule(prefs,id,-1))}><ArrowUp size={17}/></button><button type="button" aria-label={"下移 "+HOME_MODULE_LABELS[id]} disabled={index===prefs.order.length-1} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-current/15 disabled:opacity-35" onClick={()=>onChange(moveHomeModule(prefs,id,1))}><ArrowDown size={17}/></button></div>)}</div>
  <button type="button" className="mt-2 flex min-h-11 items-center gap-2 text-sm underline" onClick={()=>onChange(DEFAULT_HOME)}><RotateCcw size={16}/>恢復首頁預設</button>
 </div></details>;
}
