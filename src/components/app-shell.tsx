"use client";

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {ConnectionStatus} from "./connection-status";
import {useDailyNavRecovery} from "./daily-nav-recovery";
import { PageLoadBoundary, PageLoading } from "./page-load-boundary";
import {scheduleScroll} from "@/lib/navigation-scroll";
import {DEFAULT_HOLDING_VIEW,RECENT_KEY,parseRecent,rememberSecurity,type HoldingView,type RecentSecurity,type TaskTarget} from "@/lib/task-navigation";
import { Capacitor } from "@capacitor/core";
import { BarChart3, Moon, Palette, Search, Settings as SettingsIcon, Sun, PanelLeft } from "lucide-react";
import { Toaster, toast } from "sonner";
import type { AppState } from "@/lib/types";
import {SIDEBAR_KEY,parseSidebarMode,nextSidebarMode,type SidebarMode} from "@/lib/sidebar-preference";
import {DENSITY_KEY,parseDensity,type Density} from "@/lib/app-density";
import {APP_MOTION_KEY,parseAppMotion,type AppMotion} from "@/lib/app-motion";
import {APP_LAYOUT_KEY,APP_LAYOUT_LABELS,parseAppLayout,workbenchPage,type AppLayout,type WorkbenchPage} from "@/lib/app-layout";
import { APP_THEME_LABELS, nextAppTheme, parseAppTheme, themeClassState, type AppTheme } from "@/lib/app-theme";
import type { HoldingLookupCandidate } from "@/lib/holding-autofill";
import { emptyState } from "@/lib/demo-data";
import { withInventoryCheckpoint } from "@/lib/automatic-nav-backfill";
import { loadInitialState, getCurrentStoredRaw, PORTFOLIO_STORAGE_KEY, saveStateIfUnchanged, StalePortfolioError } from "@/lib/storage";
import {
  loadDurableInitialState,
  NativeDurabilityError,
  saveDurableState
} from "@/lib/durable-storage";
import { cn } from "@/lib/utils";
import {
  consumePendingNativeDeepLink,
  NATIVE_DEEP_LINK_EVENT,
  parseNativeDeepLink
} from "@/lib/native-deep-link";
import { syncNativeSmartAlerts } from "@/lib/native-notifications";
import { syncNativeWidgetSnapshot } from "@/lib/native-widget-sync";
import { Overview } from "./overview";
import {DEFAULT_HOME,HOME_PREF_KEY,parseHomePreferences,type HomePreferences} from "@/lib/home-modules";
import type { PortfolioTab } from "./portfolio";
import type { ResearchTab } from "./research";
import { WorkbenchHome } from "./workbench-home";

import { QuickSearch } from "./quick-search";
import {classicNav,workspaceNav,workspaceTitles,type AppSection} from "./navigation-registry";
import { NATIVE_RESUME_EVENT } from "./native-runtime-bridge";
import { Badge } from "./ui";
import {prewarmTrackedResearch} from "@/lib/research-data";
import {useResumeRefreshKey} from "./use-resume-refresh-key";
import {SharedExposureProvider} from "./shared-exposure";

// Keep both home layouts eager; defer the larger workspaces.
const Portfolio=lazy(()=>import("./portfolio").then(m=>({default:m.Portfolio})));
const Research=lazy(()=>import("./research").then(m=>({default:m.Research})));
const StrategyLab=lazy(()=>import("./strategy-lab").then(m=>({default:m.StrategyLab})));
const Settings=lazy(()=>import("./settings").then(m=>({default:m.Settings})));
type Section = AppSection;

const titles: Record<Section, { title: string; eyebrow: string }> = {
  home: { title: "投資總覽", eyebrow: "Portfolio Overview" },
  portfolio: { title: "投資組合", eyebrow: "Holdings" },
  research: { title: "研究中心", eyebrow: "Research" },
  lab: { title: "策略實驗室", eyebrow: "Strategy Lab" },
  settings: { title: "設定與資料", eyebrow: "Local Data" }
};

export function AppShell() {
  const [section, setSection] = useState<Section>("home");
  const [state, setState] = useState<AppState>(emptyState);
  const stateRef=useRef<AppState>(emptyState);
  const webBaseline=useRef<string|null|undefined>(undefined);
  const [staleTab,setStaleTab]=useState(false);
  const [theme, setTheme] = useState<AppTheme>("light");
  const [motion,setMotion]=useState<AppMotion>("standard");
  const [sidebar,setSidebar]=useState<SidebarMode>("auto");
  const [density,setDensity]=useState<Density>("standard");
  const [layout,setLayout]=useState<AppLayout>("classic");
  const [homePrefs,setHomePrefs]=useState<HomePreferences>(DEFAULT_HOME);
  const workbench=layout==="workbench";
  const [researchRequestedTab,setResearchRequestedTab]=useState<ResearchTab|undefined>();
  const researchOrigin=useRef<{section:Section;portfolioTab?:PortfolioTab;researchTab?:ResearchTab;scroll:number}|null>(null);
  // Retain one returnable workspace while a security detail is open. Clearing it
  // on explicit navigation releases scans, results and any in-memory form state.
  const [parkedResearch,setParkedResearch]=useState<{id:number;tab?:ResearchTab}|null>(null);
  const [parkedLab,setParkedLab]=useState(false);
  const clearParkedResearch=useCallback(()=>{setParkedResearch(null);setParkedLab(false);},[]);
  const currentPortfolioTab=useRef<PortfolioTab>("holdings");
  const currentResearchTab=useRef<ResearchTab>("snapshot");
  const scrollEpoch=useRef(0);
  const [holdingView,setHoldingView]=useState<HoldingView>(DEFAULT_HOLDING_VIEW);
  const [watchQuery,setWatchQuery]=useState("");
  const [recent,setRecent]=useState<RecentSecurity[]>([]);
  const recentRef=useRef<RecentSecurity[]>([]);
  const [newRecord,setNewRecord]=useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [researchKey, setResearchKey] = useState<string | undefined>();
  const [researchType, setResearchType] = useState<"stock" | "etf" | undefined>();
  const [researchRequestId, setResearchRequestId] = useState(0);
  const [quantRequestedKey, setQuantRequestedKey] = useState<string | undefined>();
  const [quantRequestId, setQuantRequestId] = useState(0);
  const [personalRequested,setPersonalRequested]=useState(false);
  const [hasRecoveryBackup, setHasRecoveryBackup] = useState(false);
  const [storageWriteBlocked, setStorageWriteBlocked] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const researchResume=useResumeRefreshKey(120_000);
  const assetRefresh=useResumeRefreshKey(120_000,15*60_000);
  const [nativeStorageDegraded, setNativeStorageDegraded] = useState(false);
  const [portfolioRequestedTab, setPortfolioRequestedTab] = useState<PortfolioTab | undefined>();
  const [portfolioHoldingCandidate, setPortfolioHoldingCandidate] = useState<HoldingLookupCandidate | undefined>();
  const [portfolioRequestId, setPortfolioRequestId] = useState(0);
  const title = useMemo(() => titles[section], [section]);
  const workspace=workbenchPage(section,portfolioRequestedTab,researchRequestedTab);
  const displayTitle=workbench&&workspace&&section!=="lab"?workspaceTitles[workspace]:title.title;
  const navigation=workbench?workspaceNav:classicNav;
  const activeNavigation=workbench?workspace:section;

  useEffect(() => {
    let cancelled = false;
    const frame = window.requestAnimationFrame(() => {
      void (async () => {
        try {
          let loaded;
          try {
            loaded = await loadDurableInitialState();
          } catch {
            loaded = {
              ...loadInitialState(),
              nativeDurabilityDegraded: Capacitor.isNativePlatform()
            };
          }

          if (cancelled) return;

          const initial = withInventoryCheckpoint(loaded.state);
          stateRef.current=initial;
          setState(initial);
          if(!Capacitor.isNativePlatform())webBaseline.current=loaded.raw;
          setHasRecoveryBackup(loaded.recoveryPreserved);
          setStorageWriteBlocked(loaded.invalidStoredState && !loaded.recoveryPreserved);
          setNativeStorageDegraded(loaded.nativeDurabilityDegraded);

          if (!loaded.invalidStoredState) {
            try {
              if(Capacitor.isNativePlatform())await saveDurableState(initial);
              else webBaseline.current=saveStateIfUnchanged(initial,webBaseline.current);
            } catch (error) {
              if (error instanceof NativeDurabilityError) {
                setNativeStorageDegraded(true);
              } else {
                if(error instanceof StalePortfolioError)setStaleTab(true);
                setStorageWriteBlocked(true);
              }
            }
          }

          let saved: string | null = null;
          try {
            saved = window.localStorage.getItem("portfoliopilot:theme");
          } catch {
            saved = null;
          }
          const initialTheme = parseAppTheme(saved, window.matchMedia("(prefers-color-scheme: dark)").matches);
          setTheme(initialTheme);
          let initialMotion:AppMotion="standard";
          try{initialMotion=parseAppMotion(window.localStorage.getItem(APP_MOTION_KEY));}catch{}
          setMotion(initialMotion);
          document.documentElement.dataset.ppMotion=initialMotion;
          try{setSidebar(parseSidebarMode(localStorage.getItem(SIDEBAR_KEY)));}catch{}
          let initialDensity:Density="standard";try{initialDensity=parseDensity(localStorage.getItem(DENSITY_KEY));}catch{}
          setDensity(initialDensity);document.documentElement.dataset.ppDensity=initialDensity;
          let storedLayout:AppLayout="classic";
          try{storedLayout=parseAppLayout(window.localStorage.getItem(APP_LAYOUT_KEY));}catch{}
          setLayout(storedLayout);
          try{
            const raw=JSON.parse(window.localStorage.getItem(HOME_PREF_KEY)??"null");
            // Migrate the former default once. Explicit custom orders and
            // hidden modules remain untouched.
            if(!window.localStorage.getItem(HOME_PREF_KEY+":asset-first")){
              const oldDefault=raw?.order?.join(",")==="market,drivers,priority"&&Array.isArray(raw?.hidden)&&raw.hidden.length===0;
              if(oldDefault)window.localStorage.setItem(HOME_PREF_KEY,JSON.stringify(DEFAULT_HOME));
              window.localStorage.setItem(HOME_PREF_KEY+":asset-first","1");
              setHomePrefs(oldDefault?DEFAULT_HOME:parseHomePreferences(raw));
            }else setHomePrefs(parseHomePreferences(raw));
          }catch{}
          try{const display=window.localStorage.getItem("portfoliopilot:holdings-display");if(display==="compact"||display==="detail"||display==="allocation")setHoldingView(v=>({...v,display}));}catch{}
          try{const restored=parseRecent(JSON.parse(window.localStorage.getItem(RECENT_KEY)??"[]"));recentRef.current=restored;setRecent(restored);}catch{}
          document.documentElement.classList.toggle("layout-workbench",storedLayout==="workbench");
          const classes = themeClassState(initialTheme);
          document.documentElement.classList.toggle("dark", classes.dark);
          document.documentElement.classList.toggle("theme-tradescope", classes.tradescope);
        } finally {
          if (!cancelled) setStorageReady(true);
        }
      })();
    });

    if (!Capacitor.isNativePlatform() && "serviceWorker" in navigator) {
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      navigator.serviceWorker.register(`${base}/sw.js`).catch(() => undefined);
    }

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(()=>{
    if(!storageReady)return;
    const controller=new AbortController();
    const connection=(navigator as Navigator & {connection?:{saveData?:boolean}}).connection;
    // Local research snapshots remain automatic on a visible foreground app,
    // but do not compete with first paint or run in data-saving mode outside research.
    if(section!=="research"&&connection?.saveData)return;
    const id=window.setTimeout(()=>{
      if(document.visibilityState==="visible")void prewarmTrackedResearch({holdings:state.holdings,watchlist:state.watchlist},controller.signal).catch(()=>undefined);
    },section==="research"?250:8000);
    return()=>{window.clearTimeout(id);controller.abort();};
  },[storageReady,researchResume,state.holdings,state.watchlist,section]);

  useEffect(() => {
    if (!storageReady || !Capacitor.isNativePlatform()) return;

    let disposed = false;
    const syncAlerts = () => {
      if (disposed) return;
      void syncNativeSmartAlerts(state).catch(() => undefined);
    };

    syncAlerts();
    window.addEventListener(NATIVE_RESUME_EVENT, syncAlerts);
    return () => {
      disposed = true;
      window.removeEventListener(NATIVE_RESUME_EVENT, syncAlerts);
    };
  }, [state, storageReady]);

  useEffect(() => {
    if (!storageReady || !Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "ios") return;
    if (storageWriteBlocked || nativeStorageDegraded) return;

    let disposed = false;
    const syncWidget = () => {
      if (disposed) return;
      // The native bridge checks the saved opt-in flag before every write.
      // A failed/offline quote download never invents stock prices.
      void syncNativeWidgetSnapshot(state).catch(() => undefined);
    };
    syncWidget();
    window.addEventListener(NATIVE_RESUME_EVENT, syncWidget);
    return () => {
      disposed = true;
      window.removeEventListener(NATIVE_RESUME_EVENT, syncWidget);
    };
  }, [state, storageReady, storageWriteBlocked, nativeStorageDegraded]);

  useEffect(() => {
    function openNativeDeepLink(value: string) {
      const target = parseNativeDeepLink(value);
      if (!target) return;

      if (target.section === "settings") {
        researchOrigin.current=null;clearParkedResearch();
        setSection("settings");
        return;
      }

      if (target.section === "portfolio") {
        researchOrigin.current=null;clearParkedResearch();
        currentPortfolioTab.current=target.tab;
        setNewRecord(false);
        setPortfolioRequestedTab(target.tab);
        setPortfolioHoldingCandidate(undefined);
        setPortfolioRequestId(v=>v+1);
        setSection("portfolio");
        scheduleScroll(scrollEpoch);
        return;
      }

      researchOrigin.current=null;clearParkedResearch();
      currentResearchTab.current=target.researchType==="etf"?"etf":"snapshot";
      setNewRecord(false);
      setResearchRequestedTab(undefined);
      setResearchKey(target.researchKey);
      setResearchType(target.researchType);
      setResearchRequestId((value) => value + 1);
      setSection("research");
      scheduleScroll(scrollEpoch);
    }

    const pending = consumePendingNativeDeepLink();
    if (pending) openNativeDeepLink(pending);

    function onNativeDeepLink(event: Event) {
      const value = (event as CustomEvent<string>).detail;
      if (typeof value === "string") {
        consumePendingNativeDeepLink();
        openNativeDeepLink(value);
      }
    }

    window.addEventListener(NATIVE_DEEP_LINK_EVENT, onNativeDeepLink);
    return () => window.removeEventListener(NATIVE_DEEP_LINK_EVENT, onNativeDeepLink);
  }, [clearParkedResearch]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((value) => !value);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(()=>{
    if(!storageReady||Capacitor.isNativePlatform())return;
    const check=()=>{try{if(webBaseline.current!==undefined&&getCurrentStoredRaw()!==webBaseline.current){setStaleTab(true);setStorageWriteBlocked(true);}}catch{setStorageWriteBlocked(true);}};
    const onStorage=(event:StorageEvent)=>{if(event.key===PORTFOLIO_STORAGE_KEY||event.key===null)check();};
    window.addEventListener("storage",onStorage);
    window.addEventListener("focus",check);
    check();
    return()=>{window.removeEventListener("storage",onStorage);window.removeEventListener("focus",check);};
  },[storageReady]);

  const updateState=useCallback((next: AppState) => {
    if(stateRef.current!==state){toast.error("資料已變更，請依最新畫面重新操作。");return false;}
    if (storageWriteBlocked) {
      toast.error("本機儲存目前不可安全寫入；請先到「我的」處理資料復原提示。");
      setSection("settings");
      return false;
    }

    const prepared = withInventoryCheckpoint(next);
    try {
      const durableWrite = Capacitor.isNativePlatform()?saveDurableState(prepared):Promise.resolve(webBaseline.current=saveStateIfUnchanged(prepared,webBaseline.current));
      stateRef.current=prepared;
      setState(prepared);

      void durableWrite
        .then(() => setNativeStorageDegraded(false))
        .catch((error) => {
          if (error instanceof NativeDurabilityError) {
            setNativeStorageDegraded(true);
            toast.error("資料已保存在目前 App，但原生耐久副本寫入失敗。請先匯出備份，之後再重試。");
            return;
          }

          setStorageWriteBlocked(true);
          toast.error("本機儲存失敗。請先匯出備份並檢查裝置儲存空間。");
        });

      return true;
    } catch (error) {
      setStorageWriteBlocked(true);
      if(error instanceof StalePortfolioError){setStaleTab(true);toast.error(error.message);return false;}
      toast.error("本機儲存失敗，這次變更沒有套用。請先匯出備份並檢查裝置儲存空間。");
      return false;
    }
  },[state,storageWriteBlocked]);

  const navRecovery=useDailyNavRecovery({state,onApply:updateState,ready:storageReady&&!storageWriteBlocked&&!nativeStorageDegraded,refreshKey:assetRefresh});

  function scrollAfter(y=0){scheduleScroll(scrollEpoch,y);}
  function recordRecent(key:string,type:"stock"|"etf"){
    const next=rememberSecurity(recentRef.current,key,type);recentRef.current=next;setRecent(next);
    try{window.localStorage.setItem(RECENT_KEY,JSON.stringify(next));}catch{}
  }
  function clearRecent(){recentRef.current=[];setRecent([]);try{window.localStorage.removeItem(RECENT_KEY);}catch{}}
  function returnResearch(){
    const origin=researchOrigin.current;const parked=parkedResearch;researchOrigin.current=null;clearParkedResearch();
    if(!origin){if(workbench)navigateWorkspace("explore");else navigate("research");return;}
    setResearchKey(undefined);setResearchType(undefined);
    setNewRecord(false);setPortfolioHoldingCandidate(undefined);
    if(origin.section==="portfolio"){
      const tab=origin.portfolioTab??"holdings";currentPortfolioTab.current=tab;setPortfolioRequestedTab(tab);setPortfolioRequestId(v=>v+1);
    }
    if(origin.section==="research"){
      const tab=origin.researchTab??"snapshot";currentResearchTab.current=tab;setResearchRequestedTab(parked?parked.tab:tab);setResearchRequestId(v=>parked?parked.id:v+1);
    }
    setSection(origin.section);scrollAfter(origin.scroll);
  }

  function openTask(target:TaskTarget){
    if(target.kind==="portfolio")navigatePortfolioTab(target.tab,!!target.newRecord);
    else if(target.kind==="research")openResearchTab(target.tab);
    else navigate("settings");
  }

  function navigate(next: Section, nextResearchKey?: string, nextResearchType?: "stock" | "etf") {
    if (next === "research") {
      if(nextResearchKey&&nextResearchType){
        if(!researchKey||section!=="research"){
          researchOrigin.current={section,portfolioTab:currentPortfolioTab.current,researchTab:currentResearchTab.current,scroll:window.scrollY};
          if(section==="research")setParkedResearch({id:researchRequestId,tab:researchRequestedTab});
          if(section==="lab")setParkedLab(true);
        }
        recordRecent(nextResearchKey,nextResearchType);
      }else {researchOrigin.current=null;clearParkedResearch();}
      currentResearchTab.current=nextResearchType==="etf"?"etf":"snapshot";
      setResearchRequestedTab(undefined);
      setResearchKey(nextResearchKey);
      setResearchType(nextResearchKey?nextResearchType:undefined);
      setResearchRequestId((value) => value + 1);
    }
    if(next!=="research"){researchOrigin.current=null;clearParkedResearch();}
    setNewRecord(false);
    if(next==="lab"){setPersonalRequested(false);setQuantRequestedKey(undefined);setQuantRequestId(v=>v+1);}
    if (next === "portfolio") {
      currentPortfolioTab.current="holdings";
      setPortfolioRequestedTab(undefined);
      setPortfolioHoldingCandidate(undefined);
      setPortfolioRequestId((value) => value + 1);
    }
    setSection(next);
    // A tab switch replaces the page content without a browser navigation.
    // Reset the document scroll after React commits, or a long report can
    // leave the destination tab opening halfway down on an iPhone.
    scrollAfter();
  }

  function openResearchTab(tab:ResearchTab){
    researchOrigin.current=null;clearParkedResearch();currentResearchTab.current=tab;
    setResearchRequestedTab(tab);setResearchKey(undefined);setResearchType(undefined);
    setResearchRequestId(v=>v+1);setSection("research");
    scrollAfter();
  }
  function navigateWorkspace(page:WorkbenchPage){
    if(page==="today")navigate("home");
    else if(page==="assets")navigatePortfolioTab("holdings");
    else if(page==="explore")openResearchTab("sectorPulse");
    else if(page==="watch")openResearchTab("watchlist");
    else if(page==="strategy")openPersonalStrategy();
    else navigatePortfolioTab("activity");
  }
  function chooseHomePrefs(next:HomePreferences){
    const safe=parseHomePreferences(next);setHomePrefs(safe);
    try{window.localStorage.setItem(HOME_PREF_KEY,JSON.stringify(safe));}catch{toast.info("首頁偏好已套用，但無法記住設定。");}
  }
  function chooseDensity(next:Density){setDensity(next);document.documentElement.dataset.ppDensity=next;try{localStorage.setItem(DENSITY_KEY,next);}catch{toast.info("密度已套用，但無法保存偏好。");}}
  function chooseSidebar(next:SidebarMode){setSidebar(next);try{localStorage.setItem(SIDEBAR_KEY,next);}catch{toast.info("側欄偏好無法保存。");}}
  function toggleSidebar(){const rail=document.querySelector(".app-desktop-sidebar");if(rail)chooseSidebar(nextSidebarMode(rail.getBoundingClientRect().width>100));}
  function chooseMotion(next:AppMotion){
    setMotion(next);document.documentElement.dataset.ppMotion=next;
    try{window.localStorage.setItem(APP_MOTION_KEY,next);}catch{toast.info("動效已套用，但無法記住偏好。");}
  }
  function chooseLayout(next:AppLayout){
    setLayout(next);
    document.documentElement.classList.toggle("layout-workbench",next==="workbench");
    try{window.localStorage.setItem(APP_LAYOUT_KEY,next);}
    catch{toast.info("版型已套用，但瀏覽器無法記住偏好。");}
  }

  function openPersonalStrategy(){
    navigate("lab");setPersonalRequested(true);
  }

  function openQuantResearch(key: string) {
    setPersonalRequested(false);
    setQuantRequestedKey(key);
    setQuantRequestId((value) => value + 1);
    researchOrigin.current=null;clearParkedResearch();
    setSection("lab");
    scrollAfter();
  }

  function navigatePortfolioTab(tab: PortfolioTab,openRecord=false) {
    researchOrigin.current=null;clearParkedResearch();currentPortfolioTab.current=tab;setNewRecord(openRecord);
    setPortfolioRequestedTab(tab);
    setPortfolioHoldingCandidate(undefined);
    setPortfolioRequestId((value) => value + 1);
    setSection("portfolio");
    scrollAfter();
  }

  function addWatchlistCandidateToPortfolio(candidate: HoldingLookupCandidate) {
    researchOrigin.current=null;clearParkedResearch();currentPortfolioTab.current="holdings";setNewRecord(false);
    setPortfolioRequestedTab("holdings");
    setPortfolioHoldingCandidate(candidate);
    setPortfolioRequestId((value) => value + 1);
    setSection("portfolio");
    scrollAfter();
  }

  function chooseTheme(next: AppTheme) {
    setTheme(next);
    const classes = themeClassState(next);
    document.documentElement.classList.toggle("dark", classes.dark);
    document.documentElement.classList.toggle("theme-tradescope", classes.tradescope);
    try {
      window.localStorage.setItem("portfoliopilot:theme", next);
    } catch {
      toast.info("主題已套用，但瀏覽器目前無法記住這個偏好。");
    }
  }

  function toggleTheme() {
    chooseTheme(nextAppTheme(theme));
  }

  if (!storageReady) {
    return (
      <div className="grid min-h-dvh place-items-center px-6 text-center text-sm text-black/45 dark:text-white/45">
        正在讀取本機投資資料…
      </div>
    );
  }

  return (
    <SharedExposureProvider state={state} refreshKey={researchResume}>
    <div className="min-h-dvh text-[#1b241f] dark:text-[#e7eee9]" data-app-layout={layout} data-sidebar-mode={sidebar} data-storage-ready={storageReady}>
      <Toaster
        theme={theme === "light" ? "light" : "dark"}
        position="top-center"
        offset={{ top: "max(5.5rem, calc(env(safe-area-inset-top, 0px) + 1rem))" }}
        mobileOffset={{ top: "max(5.5rem, calc(env(safe-area-inset-top, 0px) + 1rem))" }}
        richColors
        closeButton
      />
      <QuickSearch state={state} open={searchOpen} onOpenChange={setSearchOpen} onNavigate={navigate} workbench={workbench} onWorkspace={navigateWorkspace} onTask={openTask} recent={recent} onClearRecent={clearRecent} />

      <aside className="app-desktop-sidebar fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-black/6 bg-[#efeee9]/85 px-4 backdrop-blur-xl dark:border-white/7 dark:bg-[#0d1210]/90 md:flex md:flex-col">
        <div className="flex items-center gap-3 px-2">
          <div className="grid h-10 w-10 place-items-center rounded-[14px] bg-[#1f332a] text-white dark:bg-[#dce9e2] dark:text-[#122018]"><BarChart3 size={20} /></div>
          <p className="font-semibold tracking-tight">PortfolioPilot</p>
        </div>
        <nav className="mt-3 space-y-1">
          {navigation.map((item) => {
            const Icon = item.icon;
            return <button key={item.key} data-action-id={item.id} aria-current={activeNavigation === item.key ? "page" : undefined} aria-label={item.label} title={item.label} onClick={() => workbench?navigateWorkspace(item.key as WorkbenchPage):navigate(item.key as Section)} className={cn("flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold transition", activeNavigation === item.key ? "bg-white text-[#1f332a] shadow-sm dark:bg-white/10 dark:text-white" : "text-black/45 hover:bg-white/60 hover:text-black dark:text-white/45 dark:hover:bg-white/5 dark:hover:text-white")}><Icon size={18} /><span>{item.label}</span></button>;
          })}

        </nav>
        <button type="button" aria-label="切換側欄寬度" title="展開／收合側欄" onClick={toggleSidebar} className="pp-sidebar-toggle mt-3 flex min-h-11 w-full items-center gap-3 rounded-xl border border-current/10 px-3 text-xs"><PanelLeft size={18}/><span>切換側欄</span></button>
      </aside>

      <main className="app-mobile-main min-h-dvh md:ml-[248px]">
        <header className="app-topbar sticky top-0 z-20 border-b border-black/5 bg-[#f4f2ed] dark:border-white/6 dark:bg-[#101412]">
          <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight md:text-2xl">{displayTitle}</h1>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button data-action-id="search" onClick={() => setSearchOpen(true)} className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-black/6 bg-white/80 px-3 transition hover:bg-white dark:border-white/8 dark:bg-white/6 dark:hover:bg-white/10" aria-label="快速搜尋" aria-keyshortcuts="Meta+K Control+K">
                <Search size={17} /><span className="hidden text-xs font-semibold text-black/50 dark:text-white/50 sm:inline">搜尋</span>
              </button>
              <Badge tone={state.dataMode === "demo" ? "warn" : "neutral"}>{state.dataMode === "demo" ? "DEMO" : "LOCAL"}</Badge>
              {workbench?<button type="button" data-action-id="settings" aria-label="設定與資料" title="設定、版型與資料" onClick={()=>navigate("settings")} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-black/8 dark:border-white/10"><SettingsIcon size={18}/></button>:null}
              <button data-action-id="appearance.toggle" onClick={toggleTheme} className="app-theme-toggle grid h-11 w-11 place-items-center rounded-full border border-black/6 bg-white/80 transition hover:bg-white dark:border-white/8 dark:bg-white/6 dark:hover:bg-white/10" aria-label="切換外觀模式" title={`目前：${APP_THEME_LABELS[theme]} · 點擊切換至${APP_THEME_LABELS[nextAppTheme(theme)]}`}>
                {theme === "light" ? <Moon size={18} /> : theme === "dark" ? <Palette size={18} /> : <Sun size={18} />}
              </button>
            </div>
          </div>
        </header>

        <div key={section} className="app-page-content pp-page-enter mx-auto max-w-[1360px] py-5 md:py-8">
          <ConnectionStatus/>
          {hasRecoveryBackup || storageWriteBlocked || nativeStorageDegraded ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#b98b57]/25 bg-[#f5ece1] px-4 py-3 text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
              <div>
                <p className="text-sm font-semibold">
                  {storageWriteBlocked
                    ? staleTab?"另一個分頁已更新資料":"本機儲存暫停寫入"
                    : nativeStorageDegraded
                      ? "Native 耐久儲存需要注意"
                      : "已保留一份本機資料復原備份"}
                </p>
                <p className="mt-0.5 text-xs opacity-80">
                  {storageWriteBlocked
                    ? staleTab?"此頁已停止寫入。若有尚未儲存的輸入，請先自行保留，再重新整理讀取最新資料。":"偵測到資料異常且無法安全建立復原副本，為避免覆蓋原始資料，已停止儲存新變更。"
                    : nativeStorageDegraded
                      ? "目前畫面仍保有本機快取，但 Preferences 耐久副本暫時無法確認寫入；建議先匯出 JSON 備份。"
                      : "曾有一次本機資料無法通過驗證；原始內容沒有直接丟棄，可到「我的」匯出復原檔。"}
                </p>
              </div>
              <button onClick={() => staleTab?window.location.reload():navigate("settings")} className="min-h-11 rounded-xl border border-current/20 px-3 text-sm font-semibold">{staleTab?"重新整理":"前往處理"}</button>
            </div>
          ) : null}
          {section === "home" ? workbench?<WorkbenchHome density={density} onChange={updateState} navRecovery={navRecovery} state={state} onTask={target=>target==="integrity"?navigate("settings"):target==="lab"?navigate("lab"):navigatePortfolioTab(target)} onNavigate={navigate} onAsset={navigatePortfolioTab} homePrefs={homePrefs} onOpenEvents={()=>openResearchTab("materialEvents")}/>:<Overview density={density} onChange={updateState} navRecovery={navRecovery} state={state} onTask={target=>target==="integrity"?navigate("settings"):target==="lab"?navigate("lab"):navigatePortfolioTab(target)} homePrefs={homePrefs} onOpenEvents={()=>openResearchTab("materialEvents")} onNavigate={(target, key,type) => navigate(target, key,type)} /> : null}
          <PageLoadBoundary key={parkedLab?"lab":section}><Suspense fallback={<PageLoading/>}>
          {section === "portfolio" ? (
            <Portfolio
              key={portfolioRequestId}
              density={density}
              state={state}
              onChange={updateState}
              onOpenStrategy={openPersonalStrategy}
              onResearch={(key, type) => navigate("research", key, type)}
              requestedTab={portfolioRequestedTab}
              requestedHoldingCandidate={portfolioHoldingCandidate}
              holdingView={holdingView} onHoldingViewChange={setHoldingView} onTabChange={tab=>{currentPortfolioTab.current=tab;if(tab!=="activity")setNewRecord(false);}} openNewRecord={newRecord} onNewRecordConsumed={()=>setNewRecord(false)}
              workbench={workbench}
              onOpenJournal={()=>openResearchTab("journal")}
            />
          ) : null}
          {section === "research" ? <div hidden={!!parkedResearch} inert={!!parkedResearch} style={parkedResearch?{display:"none"}:undefined}><Research key={parkedResearch?.id??researchRequestId} parked={Boolean(parkedResearch)} density={density} state={state} onChange={updateState} researchKey={parkedResearch?undefined:researchKey} researchType={parkedResearch?undefined:researchType} requestedTab={parkedResearch?parkedResearch.tab:researchRequestedTab} workbench={workbench} onAddHolding={addWatchlistCandidateToPortfolio} onQuantResearch={openQuantResearch} onOpenLab={()=>navigate("lab")} onOpenPersonalStrategy={openPersonalStrategy} onOpenRecords={()=>navigateWorkspace("records")} onOpenExplore={returnResearch} onTabChange={tab=>{if(!parkedResearch)currentResearchTab.current=tab;}} watchQuery={watchQuery} onWatchQueryChange={setWatchQuery} onRecentSecurity={recordRecent} onOpenSecurity={(key,type)=>navigate("research",key,type)} /></div> : null}
          {section === "research" && parkedResearch ? <Research key={researchRequestId} density={density} state={state} onChange={updateState} researchKey={researchKey} researchType={researchType} requestedTab={researchRequestedTab} workbench={workbench} onAddHolding={addWatchlistCandidateToPortfolio} onQuantResearch={openQuantResearch} onOpenLab={()=>navigate("lab")} onOpenPersonalStrategy={openPersonalStrategy} onOpenRecords={()=>navigateWorkspace("records")} onOpenExplore={returnResearch} onTabChange={tab=>{currentResearchTab.current=tab;}} watchQuery={watchQuery} onWatchQueryChange={setWatchQuery} onRecentSecurity={recordRecent} onOpenSecurity={(key,type)=>navigate("research",key,type)} /> : null}
          {workbench&&section==="lab"?<button type="button" className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-medium" onClick={()=>navigateWorkspace("explore")}>← 返回探索</button>:null}
          {section === "lab" || parkedLab ? <div hidden={parkedLab} inert={parkedLab} style={parkedLab?{display:"none"}:undefined}><StrategyLab key={quantRequestId} state={state} onChange={updateState} onOpenResearch={() => workbench?openResearchTab("scanner"):navigate("research")} onOpenRisk={() => navigatePortfolioTab("risk")} quantRequestedKey={quantRequestedKey} personalRequested={personalRequested} onOpenStock={key=>navigate("research",key,"stock")} /></div> : null}
          {section === "settings" ? (
            <Settings
              state={state}
              onChange={updateState}
              theme={theme}
              onThemeChange={chooseTheme}
              motion={motion} onMotionChange={chooseMotion} density={density} onDensityChange={chooseDensity}
              layout={layout}
              onLayoutChange={chooseLayout}
              homePrefs={homePrefs} onHomePrefsChange={chooseHomePrefs}
              hasRecoveryBackup={hasRecoveryBackup}
              onRecoveryBackupCleared={() => setHasRecoveryBackup(false)}
              storageWriteBlocked={storageWriteBlocked}
              nativeStorageDegraded={nativeStorageDegraded}
              onNavigatePortfolio={navigatePortfolioTab}
            />
          ) : null}
          <span hidden data-workspace-ready={section}/>
          </Suspense></PageLoadBoundary>
        </div>
      </main>

      <nav className="app-mobile-nav fixed inset-x-0 bottom-0 z-40 border-t border-black/7 bg-[#f7f5f0] pt-2 dark:border-white/8 dark:bg-[#0f1412] md:hidden">
        <div className="grid grid-cols-5">
          {navigation.map((item) => {
            const Icon = item.icon;
            const active = activeNavigation === item.key;
            return (
              <button key={item.key} data-action-id={item.id} aria-current={active ? "page" : undefined} onClick={() => workbench?navigateWorkspace(item.key as WorkbenchPage):navigate(item.key as Section)} className={cn("flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition", active ? "text-[#1f5b40] dark:text-[#a7d8b8]" : "pp-readable-muted")}>
                <Icon size={20} strokeWidth={active ? 2.4 : 2} />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
    </SharedExposureProvider>
  );
}
