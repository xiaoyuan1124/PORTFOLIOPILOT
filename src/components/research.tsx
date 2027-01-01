"use client";

import { useMemo, useState } from "react";
import {watchlistNavigation} from "@/lib/watchlist-navigation";
import {watchlistKey} from "@/lib/watchlist";
import type { AppState } from "@/lib/types";
import type { HoldingLookupCandidate } from "@/lib/holding-autofill";
import { CompanySnapshotResearch } from "./company-snapshot-research";
import { MaterialEventsResearch } from "./material-events-research";
import { RevenueResearch } from "./revenue-research";
import { ValuationResearch } from "./valuation-research";
import { Scanner } from "./scanner";
import { PersonalStrategyLink, PersonalStrategyScanner } from "./personal-strategy-coach";
import { SectorPulseResearch } from "./sector-pulse-research";
import { Journal } from "./journal";
import { EtfResearch } from "./etf-research";
import type {Density} from "@/lib/app-density";
import {RESEARCH_TOOL_ORDER_KEY,parseResearchToolOrder,researchToolOrder,prioritizeResearchTool,type ResearchToolKey} from "@/lib/research-tool-order";
import {toast} from "sonner";
import { Watchlist } from "./watchlist";
import {TrackedResearchPanel} from "./tracked-research-panel";
import { DecisionScanner } from "./decision-scanner";
import { Star,ChartNoAxesCombined,ScanSearch,Search,Layers3,FileText,TrendingUp,Scale,FlaskConical,ChevronLeft,ChevronRight } from "lucide-react";

export type ResearchTab = "snapshot" | "etf" | "materialEvents" | "sectorPulse" | "revenue" | "valuation" | "watchlist" | "scanner" | "journal";
type ResearchArea = "security" | "market" | "strategy" | "notes";

const areas: Array<{ key: ResearchArea; label: string; defaultTab: ResearchTab }> = [
  { key: "security", label: "標的", defaultTab: "snapshot" },
  { key: "market", label: "市場", defaultTab: "materialEvents" },
  { key: "strategy", label: "選股", defaultTab: "watchlist" },
  { key: "notes", label: "筆記", defaultTab: "journal" }
];

const tabsByArea: Record<ResearchArea, Array<{ key: ResearchTab; label: string }>> = {
  security: [
    { key: "snapshot", label: "標的總覽" },
    { key: "etf", label: "ETF 深度" }
  ],
  market: [
    { key: "materialEvents", label: "持股重訊" },
    { key: "sectorPulse", label: "族群脈動" },
    { key: "revenue", label: "公司營收" },
    { key: "valuation", label: "市場估值" }
  ],
  strategy: [
    { key: "watchlist", label: "自選清單" },
    { key: "scanner", label: "選股 Scanner" }
  ],
  notes: [
    { key: "journal", label: "投資筆記" }
  ]
};

function areaForTab(tab: ResearchTab): ResearchArea {
  if (tab === "snapshot" || tab === "etf") return "security";
  if (tab === "materialEvents" || tab === "sectorPulse" || tab === "revenue" || tab === "valuation") return "market";
  if (tab === "watchlist" || tab === "scanner") return "strategy";
  return "notes";
}

export function Research({
  state,
  onChange,
  researchKey,
  researchType,
  onAddHolding,
  onQuantResearch,
  requestedTab,
  workbench=false,density="standard",
  onOpenLab,onOpenPersonalStrategy,
  onOpenRecords,
  onOpenSecurity,
  onOpenExplore,onTabChange,watchQuery,onWatchQueryChange,onRecentSecurity,parked=false
}: {
  state: AppState;
  onChange: (state: AppState) => boolean;
  researchKey?: string;
  researchType?: "stock" | "etf";
  onAddHolding?: (candidate: HoldingLookupCandidate) => void;
  onQuantResearch?: (key: string) => void;
  requestedTab?:ResearchTab;
  workbench?:boolean;density?:Density;
  onOpenLab?:()=>void;
  onOpenPersonalStrategy?:()=>void;
  onOpenRecords?:()=>void;
  onOpenSecurity?:(key:string,type:"stock"|"etf")=>void;
  onOpenExplore?:()=>void;parked?:boolean;
  onTabChange?:(tab:ResearchTab)=>void;watchQuery?:string;onWatchQueryChange?:(query:string)=>void;onRecentSecurity?:(key:string,type:"stock"|"etf")=>void;
}) {
  const [tab, setTabState] = useState<ResearchTab>(requestedTab??(researchType === "etf" ? "etf" : "snapshot"));
  function setTab(next:ResearchTab){setTabState(next);setBrowseKey(undefined);onTabChange?.(next);}
  const [snapshotKey, setSnapshotKey] = useState(researchKey);
  const [snapshotRequestId, setSnapshotRequestId] = useState(0);
  const [etfRequestedKey, setEtfRequestedKey] = useState<string | undefined>(
    researchType === "etf" ? researchKey : undefined
  );
  const area = useMemo(() => areaForTab(tab), [tab]);
  const [advanced,setAdvanced]=useState(false);
  const [savedToolOrder,setSavedToolOrder]=useState<ResearchToolKey[]>(()=>{try{return parseResearchToolOrder(typeof window==="undefined"?null:window.localStorage.getItem(RESEARCH_TOOL_ORDER_KEY));}catch{return parseResearchToolOrder(null);}});
  const [priorityTool,setPriorityTool]=useState<ResearchToolKey>("snapshot");
  const toolOrder=researchToolOrder(density,savedToolOrder);
  const primaryTools=toolOrder.slice(0,4),secondaryTools=toolOrder.slice(4);
  function saveToolOrder(reset=false){
    const next=reset?parseResearchToolOrder(null):prioritizeResearchTool(savedToolOrder,priorityTool);
    try{
      if(reset)window.localStorage.removeItem(RESEARCH_TOOL_ORDER_KEY);
      else window.localStorage.setItem(RESEARCH_TOOL_ORDER_KEY,JSON.stringify(next));
      setSavedToolOrder(next);
      toast.success(reset?"已恢復探索工具排序":"已置頂研究工具");
    }catch{toast.error("無法保存本機工具排序，原設定未變更");}
  }
  const [browseKey,setBrowseKey]=useState(researchKey);
  const browse=watchlistNavigation(state.watchlist??[],browseKey);
  function selectedSecurity(key:string,type:"stock"|"etf"){setBrowseKey(key);onRecentSecurity?.(key,type);}
  function clearBrowse(){setBrowseKey(undefined);}

  function openStockFromEtf(key: string) {
    if(onOpenSecurity){onOpenSecurity(key,"stock");return;}
    setSnapshotKey(key);
    setSnapshotRequestId((value) => value + 1);
    setTab("snapshot");
  }

  function openFromWatchlist(key: string, type: "stock" | "etf") {
    if(onOpenSecurity){onOpenSecurity(key,type);return;}
    if (type === "etf") {
      setEtfRequestedKey(key);
      setTab("etf");
      return;
    }
    setSnapshotKey(key);
    setSnapshotRequestId((value) => value + 1);
    setTab("snapshot");
  }

  const tools=[{key:"snapshot",label:"個股研究",icon:Search},{key:"etf",label:"ETF 深度",icon:Layers3},{key:"sectorPulse",label:"產業強弱",icon:TrendingUp},{key:"scanner",label:"選股 Scanner",icon:ScanSearch},{key:"materialEvents",label:"持股重訊",icon:FileText},{key:"revenue",label:"公司營收",icon:ChartNoAxesCombined},{key:"valuation",label:"市場估值",icon:Scale}] as const;
  const orderedTools=toolOrder.map(key=>tools.find(item=>item.key===key)!);
  return (
    <div className="w-full min-w-0 max-w-full space-y-3" data-testid={parked?undefined:"research-workspace"}>
      {workbench&&requestedTab==="watchlist"?<div className="flex items-center gap-2 text-sm opacity-75"><Star size={16}/>管理自選股票與 ETF，或批次檢查買進條件。</div>:null}
      {workbench&&requestedTab==="journal"?<button type="button" className="min-h-11 text-sm font-medium" onClick={onOpenRecords}>← 返回交易紀錄</button>:null}
      {researchKey&&onOpenExplore?<button type="button" className="min-h-11 text-sm font-medium" onClick={onOpenExplore}>← 返回上一區</button>:null}
      {browse&&onOpenSecurity&&<div className="flex items-center justify-between gap-2 rounded-lg border border-current/15 px-2 py-1" data-testid="watchlist-browse" role="group" aria-label="自選連續瀏覽"><button type="button" aria-label="上一檔自選股" disabled={!browse.previous} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-current/15 disabled:opacity-40" onClick={()=>{if(browse.previous)onOpenSecurity(watchlistKey(browse.previous),browse.previous.type);}}><ChevronLeft size={20}/></button><div className="min-w-0 text-center"><strong className="block truncate text-sm">{browse.current.symbol} {browse.current.name}</strong><span className="text-xs opacity-90" aria-live="polite">{browse.index+1} / {browse.total} · 自選</span></div><button type="button" aria-label="下一檔自選股" disabled={!browse.next} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-current/15 disabled:opacity-40" onClick={()=>{if(browse.next)onOpenSecurity(watchlistKey(browse.next),browse.next.type);}}><ChevronRight size={20}/></button></div>}
      {workbench&&!researchKey&&requestedTab!=="journal"?<div className="workbench-tools" role="group" aria-label="探索工具">
        <button type="button" aria-pressed={tab==="watchlist"} onClick={()=>setTab("watchlist")}><Star size={17}/><span>自選清單</span></button>
        {orderedTools.filter(item=>primaryTools.includes(item.key)).map(item=><button key={item.key} data-research-tool={item.key} type="button" aria-pressed={tab===item.key} onClick={()=>setTab(item.key)}><item.icon size={17}/><span>{item.label}</span></button>)}
        <button type="button" className="col-span-full" aria-expanded={advanced} onClick={()=>setAdvanced(v=>!v)}>{advanced?"收合進階工具":"更多市場與策略工具"}{!advanced&&secondaryTools.some(key=>key===tab)?" · "+tools.find(t=>t.key===tab)?.label:""}</button>
        {advanced&&<>{orderedTools.filter(item=>secondaryTools.includes(item.key)).map(item=><button key={item.key} data-research-tool={item.key} type="button" aria-pressed={tab===item.key} onClick={()=>setTab(item.key)}><item.icon size={17}/><span>{item.label}</span></button>)}{onOpenLab?<button type="button" onClick={onOpenLab}><FlaskConical size={17}/><span>策略實驗室</span></button>:null}</>}
      </div>:null}
      {density==="professional"&&advanced&&workbench&&!researchKey&&requestedTab!=="journal"&&<details className="rounded-lg border border-current/10 px-3" data-testid="research-tool-order"><summary className="flex min-h-11 items-center cursor-pointer text-sm font-medium">自訂探索工具排序</summary><div className="space-y-2 pb-3"><p className="text-xs pp-readable-muted">前四項直接顯示，其餘保留於進階工具。置頂不會切換目前研究或改動資料。</p><label className="block text-xs pp-readable-muted">選擇置頂工具<select className="field mt-1" value={priorityTool} onChange={event=>setPriorityTool(event.target.value as ResearchToolKey)}>{tools.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select></label><div className="flex flex-wrap gap-2"><button type="button" disabled={toolOrder[0]===priorityTool} className="min-h-11 rounded-lg border border-current/15 px-3 text-sm font-medium disabled:opacity-50" onClick={()=>saveToolOrder()}>移至第一個</button><button type="button" className="min-h-11 rounded-lg border border-current/15 px-3 text-sm font-medium" onClick={()=>saveToolOrder(true)}>恢復工具排序</button></div></div></details>}
      {!workbench?<div className="grid grid-cols-4 gap-1 rounded-2xl border border-black/6 bg-white/70 p-1 dark:border-white/8 dark:bg-white/4">
        {areas.map((item) => {
          const active = area === item.key;
          return (
            <button
              key={item.key}
              onClick={() => setTab(item.defaultTab)}
              aria-pressed={active}
              className={`min-h-11 rounded-xl px-2 text-sm font-semibold transition ${active ? "bg-[#1f332a] text-white shadow-sm dark:bg-[#dce9e2] dark:text-[#122018]" : "text-black/50 hover:text-black dark:text-white/50 dark:hover:text-white"}`}
            >
              {item.label}
            </button>
          );
        })}
      </div>:null}

      {!workbench&&tabsByArea[area].length > 1 ? (
        <div className="flex max-w-full gap-2 overflow-x-auto pb-1">
          {tabsByArea[area].map((item) => (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              aria-pressed={tab === item.key}
              className={`min-h-11 whitespace-nowrap rounded-full border px-3 text-xs font-semibold transition ${tab === item.key ? "border-[#315f49]/25 bg-[#e7f1e9] text-[#245238] dark:border-[#8ec7a3]/25 dark:bg-[#173426] dark:text-[#a9d7b7]" : "border-black/7 bg-white/55 pp-readable-muted dark:border-white/8 dark:bg-white/4"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {tab === "snapshot" ? <CompanySnapshotResearch key={snapshotRequestId+":"+density} density={density} state={state} requestedKey={snapshotKey} onQuantResearch={onQuantResearch} onChange={onChange} workbench={workbench} onRecentSecurity={selectedSecurity} onClearSelection={clearBrowse} /> : null}
      {tab === "etf" ? <EtfResearch key={(etfRequestedKey ?? "default")+":"+density} density={density} state={state} onChange={onChange} onOpenStock={openStockFromEtf} requestedKey={etfRequestedKey} onRecentSecurity={selectedSecurity} onClearSelection={clearBrowse} /> : null}
      {tab === "materialEvents" ? <MaterialEventsResearch state={state} /> : null}
      {tab === "sectorPulse" ? <SectorPulseResearch state={state} /> : null}
      {tab === "revenue" ? <RevenueResearch state={state} /> : null}
      {tab === "valuation" ? <ValuationResearch state={state} /> : null}
      {tab === "watchlist" ? <><Watchlist state={state} onChange={onChange} onOpenResearch={openFromWatchlist} onAddHolding={onAddHolding} workbench={workbench} savedQuery={watchQuery} onQueryChange={onWatchQueryChange}/>{workbench?<DecisionScanner key={(state.watchlist??[]).map(w=>w.venue+":"+w.symbol).sort().join("|")} state={state} onOpenStock={openStockFromEtf} defaultScope="watch" trackChanges onChange={onChange}/>:null}</> : null}
      {tab === "scanner" ? <>{state.personalStrategy?<PersonalStrategyScanner key={JSON.stringify(state.personalStrategy)} state={state} strategy={state.personalStrategy} onOpenStock={openStockFromEtf} onEdit={onOpenPersonalStrategy??onOpenLab} onChange={onChange}/>:onOpenPersonalStrategy?<PersonalStrategyLink state={state} onOpen={onOpenPersonalStrategy}/>:null}<Scanner state={state} onOpenStock={openStockFromEtf} onChange={onChange} /></> : null}
      {tab === "journal" ? <Journal state={state} onChange={onChange} /> : null}
      {!researchKey&&["snapshot","watchlist","scanner"].includes(tab)&&<TrackedResearchPanel state={state} onOpen={openFromWatchlist}/>}
    </div>
  );
}
