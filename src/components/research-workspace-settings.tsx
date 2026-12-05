"use client";
import {useId,useState} from "react";
import {toast} from "sonner";
import {STOCK_RESEARCH_DEFAULT_KEY,STOCK_RESEARCH_TABS,type StockResearchTab} from "@/lib/stock-research-presentation";
import {ETF_RESEARCH_DEFAULT_KEY,ETF_RESEARCH_SECTIONS,type EtfResearchSection} from "@/lib/etf-research-presentation";
import {RESEARCH_TOOL_ORDER_KEY,RESEARCH_TOOL_KEYS,prioritizeResearchTool,type ResearchToolKey} from "@/lib/research-tool-order";
import {STOCK_CARD_ORDER_KEY,STOCK_RESEARCH_CARDS,moveStockCard,type StockResearchCard} from "@/lib/stock-card-order";
import {ETF_CARD_ORDER_KEY,ETF_RESEARCH_CARDS,moveEtfCard,type EtfResearchCard} from "@/lib/etf-card-order";
import {readResearchPreferences,resetResearchPreferences} from "@/lib/research-workspace-preferences";
import {RESEARCH_COLLAPSE_KEY,COLLAPSIBLE_RESEARCH_CARDS,toggleResearchCollapse} from "@/lib/research-card-collapse";
import {ArrowUp,ArrowDown} from "lucide-react";
const TOOL_LABELS:Record<ResearchToolKey,string>={snapshot:"個股研究",etf:"ETF 深度",sectorPulse:"產業強弱",scanner:"選股 Scanner",materialEvents:"持股重訊",revenue:"公司營收",valuation:"市場估值"};
function read(){try{return typeof window==="undefined"?null:readResearchPreferences(window.localStorage);}catch{return null;}}
function OrderRows<T extends string>({items,order,onMove}:{items:readonly {key:T;label:string}[];order:T[];onMove:(key:T,direction:-1|1)=>void}){
 return <div className="divide-y divide-current/10">{order.map((key,index)=>{const label=items.find(item=>item.key===key)?.label??key;return <div key={key} className="flex items-center gap-2 py-1"><span className="min-w-0 flex-1 text-sm">{label}</span><button type="button" aria-label={"上移 "+label} disabled={index===0} onClick={()=>onMove(key,-1)} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-current/15 disabled:opacity-50"><ArrowUp size={16}/></button><button type="button" aria-label={"下移 "+label} disabled={index===order.length-1} onClick={()=>onMove(key,1)} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-current/15 disabled:opacity-50"><ArrowDown size={16}/></button></div>;})}</div>;
}
export function ResearchWorkspaceSettings(){
 const [prefs,setPrefs]=useState(read);
 const id=useId();
 const [tool,setTool]=useState<ResearchToolKey>("snapshot");
 const [confirmReset,setConfirmReset]=useState(false);
 function save(key:string,value:string|null){
  try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);setPrefs(read());toast.success("已保存研究偏好");}
  catch{toast.error("無法保存本機研究偏好");}
 }
 function reset(){
  try{
   const result=resetResearchPreferences(localStorage);setPrefs(read());setConfirmReset(false);
   if(result.ok)toast.success("已恢復所有研究偏好");
   else toast.error(result.restored?"重設失敗，已恢復原設定":"重設未完全成功，請檢查目前研究偏好");
  }catch{toast.error("無法讀取本機研究偏好，未開始重設");}
 }
 return <details className="rounded-xl border border-current/15 px-3" data-testid="research-workspace-settings"><summary className="min-h-11 flex items-center cursor-pointer text-sm font-semibold">專業工作區設定</summary>
 {!prefs?<p role="status" className="pb-3 text-xs pp-readable-muted">目前無法讀取本機偏好。<button type="button" className="min-h-11 px-2 underline" onClick={()=>setPrefs(read())}>重新讀取</button></p>:<div className="space-y-3 pb-3">
 <p className="text-xs pp-readable-muted">集中管理研究偏好；僅專業模式套用，探索排序限工作台版型。返回研究頁後生效，不影響投資資料。</p>
 <div><label htmlFor={id+"-stock"} className="block text-sm">個股預設分頁</label><select id={id+"-stock"} className="field mt-1" value={prefs.stock??""} onChange={event=>save(STOCK_RESEARCH_DEFAULT_KEY,event.target.value as StockResearchTab||null)}><option value="">系統預設</option>{STOCK_RESEARCH_TABS.map(tab=><option key={tab.key} value={tab.key}>{tab.label}</option>)}</select></div>
 <div><label htmlFor={id+"-etf"} className="block text-sm">ETF 預設區段</label><select id={id+"-etf"} className="field mt-1" value={prefs.etf??""} onChange={event=>save(ETF_RESEARCH_DEFAULT_KEY,event.target.value as EtfResearchSection||null)}><option value="">系統預設</option>{ETF_RESEARCH_SECTIONS.map(section=><option key={section.key} value={section.key}>{section.label}</option>)}</select></div>
 <details className="rounded-lg border border-current/10 px-2"><summary className="min-h-11 flex items-center text-sm font-medium cursor-pointer">探索工具排序</summary><p className="text-xs pp-readable-muted">前四項：{prefs.tools.slice(0,4).map(key=>TOOL_LABELS[key]).join("、")}</p><div className="mt-2"><label htmlFor={id+"-tool"} className="block text-xs">選擇置頂工具</label><select id={id+"-tool"} className="field mt-1" value={tool} onChange={event=>setTool(event.target.value as ResearchToolKey)}>{RESEARCH_TOOL_KEYS.map(key=><option key={key} value={key}>{TOOL_LABELS[key]}</option>)}</select></div><button type="button" className="min-h-11 my-2 rounded-lg border border-current/15 px-3 text-sm disabled:opacity-50" disabled={prefs.tools[0]===tool} onClick={()=>save(RESEARCH_TOOL_ORDER_KEY,JSON.stringify(prioritizeResearchTool(prefs.tools,tool)))}>移至第一個</button></details>
 <details className="rounded-lg border border-current/10 px-2"><summary className="min-h-11 flex items-center text-sm font-medium cursor-pointer">個股研究卡片</summary><OrderRows<StockResearchCard> items={STOCK_RESEARCH_CARDS} order={prefs.stockCards} onMove={(key,direction)=>save(STOCK_CARD_ORDER_KEY,JSON.stringify(moveStockCard(prefs.stockCards,key,direction)))}/></details>
 <details className="rounded-lg border border-current/10 px-2"><summary className="min-h-11 flex items-center text-sm font-medium cursor-pointer">ETF 研究卡片</summary><OrderRows<EtfResearchCard> items={ETF_RESEARCH_CARDS} order={prefs.etfCards} onMove={(key,direction)=>save(ETF_CARD_ORDER_KEY,JSON.stringify(moveEtfCard(prefs.etfCards,key,direction)))}/></details>
 <details className="rounded-lg border border-current/10 px-2"><summary className="min-h-11 flex items-center text-sm font-medium cursor-pointer">次要卡片預設收合</summary><p className="text-xs pp-readable-muted">只影響全部／總覽分頁，可隨時展開；切換到專屬分頁時完整顯示。風險、成分股及資料狀態保持原樣。</p><div role="group" aria-label="次要卡片預設收合" className="divide-y divide-current/10 pb-2">{COLLAPSIBLE_RESEARCH_CARDS.map(card=><label key={card.key} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={prefs.collapsedCards.includes(card.key)} onChange={()=>save(RESEARCH_COLLAPSE_KEY,JSON.stringify(toggleResearchCollapse(prefs.collapsedCards,card.key)))}/><span>{card.label}</span></label>)}</div></details>
 {confirmReset?<div role="group" aria-label="確認恢復研究偏好" className="pp-status-panel p-2 space-y-2"><p className="text-xs">只恢復上述研究偏好，不改動持股、交易、歷史淨值或其他設定。</p><div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-lg border border-current/15 px-3 text-sm" onClick={reset}>確認恢復研究偏好</button><button type="button" className="min-h-11 px-3 text-sm" onClick={()=>setConfirmReset(false)}>取消恢復</button></div></div>:<button type="button" className="min-h-11 text-sm underline" onClick={()=>setConfirmReset(true)}>恢復所有研究偏好</button>}
 </div>}
 </details>;
}
