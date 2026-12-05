"use client";

import { useMemo, useState } from "react";
import type {HoldingView} from "@/lib/task-navigation";
import type { AppState } from "@/lib/types";
import type { HoldingLookupCandidate } from "@/lib/holding-autofill";
import { ActivityLedger } from "./activity-ledger";
import {PositionSimulator} from "./position-simulator";
import { AllocationTargets } from "./allocation-targets";
import { DividendCenter } from "./dividend-center";
import { EtfLookThrough } from "./etf-lookthrough";
import { HoldingsPanel } from "./holdings";
import { PortfolioRisk } from "./portfolio-risk";
import { PortfolioReportView } from "./portfolio-report";
import { Performance } from "./performance";
import {DailyPortfolioDrivers} from "./daily-portfolio-drivers";
import type {Density} from "@/lib/app-density";

export type PortfolioTab = "holdings" | "lookthrough" | "risk" | "targets" | "dividends" | "activity" | "performance" | "report";
type PortfolioArea = "overview" | "activity" | "performance" | "planning";

const areas: Array<{ key: PortfolioArea; label: string; defaultTab: PortfolioTab }> = [
  { key: "overview", label: "總覽", defaultTab: "holdings" },
  { key: "activity", label: "活動", defaultTab: "activity" },
  { key: "performance", label: "績效", defaultTab: "performance" },
  { key: "planning", label: "規劃", defaultTab: "targets" }
];

const tabsByArea: Record<PortfolioArea, Array<{ key: PortfolioTab; label: string }>> = {
  overview: [
    { key: "holdings", label: "持股" },
    { key: "lookthrough", label: "ETF 穿透" },
    { key: "risk", label: "風險曝險" }
  ],
  activity: [
    { key: "activity", label: "交易／現金流" },
    { key: "dividends", label: "股息" }
  ],
  performance: [
    { key: "performance", label: "績效" },
    { key: "report", label: "報告" }
  ],
  planning: [
    { key: "targets", label: "配置目標" }
  ]
};

function areaForTab(tab: PortfolioTab): PortfolioArea {
  if (tab === "holdings" || tab === "lookthrough" || tab === "risk") return "overview";
  if (tab === "activity" || tab === "dividends") return "activity";
  if (tab === "performance" || tab === "report") return "performance";
  return "planning";
}

export function Portfolio({
  state,
  onChange,
  onResearch,
  requestedTab,
  requestedHoldingCandidate,
  workbench=false,density="standard",
  onOpenJournal,holdingView,onHoldingViewChange,onTabChange,openNewRecord=false,onNewRecordConsumed
}: {
  state: AppState;
  onChange: (state: AppState) => boolean;
  onResearch?: (researchKey: string, researchType: "stock" | "etf") => void;
  requestedTab?: PortfolioTab;
  requestedHoldingCandidate?: HoldingLookupCandidate;
  workbench?:boolean;density?:Density;
  onOpenJournal?:()=>void;
  holdingView?:HoldingView;onHoldingViewChange?:(view:HoldingView)=>void;onTabChange?:(tab:PortfolioTab)=>void;openNewRecord?:boolean;onNewRecordConsumed?:()=>void;
}) {
  const [performanceSection,setPerformanceSection]=useState<"returns"|"daily"|"history"|"records">("returns");
  const [tab, setTabState] = useState<PortfolioTab>(requestedTab ?? "holdings");
  function setTab(next:PortfolioTab){setTabState(next);onTabChange?.(next);}
  const area = useMemo(() => areaForTab(tab), [tab]);
  const recordMode=workbench&&(requestedTab==="activity"||requestedTab==="dividends");
  const workspaceArea=tab==="lookthrough"||tab==="targets"?"allocation":tab==="performance"||tab==="report"?"performance":tab==="risk"?"risk":"holdings";
  const workspaceTabs=[{key:"holdings",label:"持股",tab:"holdings"},{key:"performance",label:"績效",tab:"performance"},{key:"allocation",label:"配置",tab:"targets"},{key:"risk",label:"風險",tab:"risk"}] as const;

  return (
    <div className="space-y-4">
      {workbench?<div className="workbench-tabs" role="group" aria-label={recordMode?"紀錄分類":"資產分類"}>
        {recordMode?<>{[{key:"activity",label:"交易／現金流"},{key:"dividends",label:"股息"}] .map(item=><button type="button" key={item.key} aria-pressed={tab===item.key} onClick={()=>setTab(item.key as PortfolioTab)}>{item.label}</button>)}{onOpenJournal?<button type="button" onClick={onOpenJournal}>投資筆記</button>:null}</>:workspaceTabs.map(item=><button type="button" key={item.key} aria-pressed={workspaceArea===item.key} onClick={()=>setTab(item.tab)}>{item.label}</button>)}
      </div>:<div className="grid grid-cols-4 gap-1 rounded-2xl border border-black/6 bg-white/70 p-1 dark:border-white/8 dark:bg-white/4">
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
      </div>}

      {workbench&&!recordMode&&(workspaceArea==="allocation"||workspaceArea==="performance")?<div className="workbench-subtabs" role="group" aria-label="資產細項">
        {(workspaceArea==="allocation"?[{key:"targets",label:"配置目標"},{key:"lookthrough",label:"ETF 穿透"}]:[{key:"performance",label:"績效分析"},{key:"report",label:"投資報告"}]).map(item=><button type="button" key={item.key} aria-pressed={tab===item.key} onClick={()=>setTab(item.key as PortfolioTab)}>{item.label}</button>)}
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

      {tab === "holdings" ? <HoldingsPanel state={state} onChange={onChange} onResearch={onResearch} onOpenEtfLookthrough={() => setTab("lookthrough")} requestedCandidate={requestedHoldingCandidate} workbench={workbench} density={density} view={holdingView} onViewChange={onHoldingViewChange} /> : null}
      {tab === "lookthrough" ? <EtfLookThrough state={state} onChange={onChange} /> : null}
      {tab === "risk" ? <PortfolioRisk state={state} /> : null}
      {tab === "targets" ? <><PositionSimulator state={state}/><AllocationTargets state={state} onChange={onChange} /></> : null}
      {tab === "dividends" ? <DividendCenter state={state} /> : null}
      {tab === "activity" ? <ActivityLedger state={state} onChange={onChange} openNewRecord={openNewRecord} onNewRecordConsumed={onNewRecordConsumed} /> : null}
      {tab === "performance" ? workbench?<div className="space-y-3" data-testid="performance-workspace"><div role="group" aria-label="績效閱讀區段" className="pp-section-switch">{([["returns","投資報酬"],["daily","當日變動"],["history","歷史淨值"],["records","紀錄與費用"]] as const).map(([id,label])=><button key={id} type="button" aria-pressed={performanceSection===id} onClick={()=>setPerformanceSection(id)}>{label}</button>)}</div>{performanceSection==="daily"?<DailyPortfolioDrivers state={state} onNavigate={(_,key,type)=>{if(key&&type)onResearch?.(key,type);}}/>:<Performance state={state} density={density} section={performanceSection}/>}</div>:<Performance state={state} density={density}/> : null}
      {tab === "report" ? <PortfolioReportView state={state} /> : null}
    </div>
  );
}
