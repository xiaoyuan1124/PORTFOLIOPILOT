"use client";
import {ArrowUp,ArrowDown,RotateCcw} from "lucide-react";
import {DEFAULT_HOME,HOME_MODULE_LABELS,moveHomeModule,toggleHomeModule,type HomePreferences} from "@/lib/home-modules";
export function HomeModuleSettings({prefs,onChange,focused=false}:{prefs:HomePreferences;onChange:(prefs:HomePreferences)=>void;focused?:boolean}){
 const visible=prefs.order.filter(id=>!focused||id!=="drivers");
 function move(id:typeof visible[number],delta:-1|1){const target=visible[visible.indexOf(id)+delta];if(!target)return;let next=moveHomeModule(prefs,id,delta);if(focused&&next.order.indexOf(id)!==prefs.order.indexOf(target))next=moveHomeModule(next,id,delta);onChange(next);}
 return <details className="rounded-xl border border-current/15 p-3"><summary className="min-h-11 flex items-center cursor-pointer font-semibold">首頁模組與排序</summary>
  <p className="mb-2 text-xs opacity-90">{focused?"今日固定顯示總資產；持股與當日變動請至資產頁。風險與資料狀態不可隱藏。排序與經典版共用。":"經典版總資產與持倉固定在最上方；風險與資料狀態不可隱藏，其他模組可調整。"}</p>
  <div role="group" aria-label="首頁模組" className="divide-y divide-current/10">{visible.map((id,index)=><div key={id} className="flex items-center gap-1 py-2"><label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-sm"><input type="checkbox" checked={!prefs.hidden.includes(id)} disabled={id==="priority"} onChange={()=>onChange(toggleHomeModule(prefs,id))}/><span>{HOME_MODULE_LABELS[id]}{id==="priority"&&<span className="block text-xs opacity-90">必須顯示</span>}</span></label><button type="button" aria-label={"上移 "+HOME_MODULE_LABELS[id]} disabled={index===0} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-current/15 disabled:opacity-35" onClick={()=>move(id,-1)}><ArrowUp size={17}/></button><button type="button" aria-label={"下移 "+HOME_MODULE_LABELS[id]} disabled={index===visible.length-1} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-current/15 disabled:opacity-35" onClick={()=>move(id,1)}><ArrowDown size={17}/></button></div>)}</div>
  <button type="button" className="mt-2 flex min-h-11 items-center gap-2 text-sm underline" onClick={()=>onChange(DEFAULT_HOME)}><RotateCcw size={16}/>恢復首頁預設</button>
 </details>;
}
