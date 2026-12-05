"use client";

import { useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CircleAlert, DatabaseBackup, Download, ExternalLink, FileSpreadsheet, Info, LifeBuoy, RotateCcw, ShieldCheck, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { demoState, emptyState } from "@/lib/demo-data";
import { localDateKey } from "@/lib/calc";
import { portfolioDataIntegrity, type DataIntegrityActionTarget } from "@/lib/data-integrity";
import { parseTaiwanBrokerInventoryCsv } from "@/lib/broker-inventory-csv";
import {
  historicalTradeCsvBatches,
  historicalTradeCsvBatchToCsv,
  historicalTradeCsvTemplate,
  importHistoricalTradeCsv,
  previewHistoricalTradeCsv,
  undoHistoricalTradeCsvBatch,
  type HistoricalTradeCsvBatchSummary,
  type HistoricalTradeCsvPreview
} from "@/lib/historical-trade-csv";
import { buildHoldingLookupCatalog } from "@/lib/holding-autofill";
import { loadBundledTwQuotes } from "@/lib/market-data";
import { loadBundledRevenue } from "@/lib/revenue-data";
import type { AppState, Market } from "@/lib/types";
import {APP_LAYOUT_MODES,APP_LAYOUT_LABELS,type AppLayout} from "@/lib/app-layout";
import {DEFAULT_HOME,type HomePreferences} from "@/lib/home-modules";
import {HomeModuleSettings} from "./home-module-settings";
import {DENSITIES,DENSITY_LABELS,EXPERIENCE,type Density} from "@/lib/app-density";
import {DEFAULT_READING,TEXT_SCALES,PNL_SCHEMES,PNL_LABELS,type ReadingPreferences} from "@/lib/reading-preferences";
import {APP_MOTION_MODES,APP_MOTION_LABELS,type AppMotion} from "@/lib/app-motion";
import { APP_THEME_LABELS, APP_THEME_MODES, APP_THEME_SWATCHES, type AppTheme } from "@/lib/app-theme";
import {
  csvTemplate,
  downloadText,
  holdingsToCsv,
  parseBackup,
  parseHoldingsCsv,
  serializeBackup
} from "@/lib/local-data";
import { clearRecoveryBackup, getBeforeReplacementState, getCurrentStoredRaw, getRecoveryBackupRaw, preserveBeforeReplacement } from "@/lib/storage";
import {prepareBackupRestore,confirmBackupRestore,type BackupRestorePreview} from "@/lib/backup-restore-preview";
import {
  commitHoldingsImport,
  createHoldingsImportUndo,
  csvImportStateSignature,
  previewHoldingsImport,
  undoHoldingsImport,
  type HoldingsCsvImportPreview,
  type HoldingsImportUndo
} from "@/lib/holdings-csv-preview";
import { saveDurableState } from "@/lib/durable-storage";
import { Capacitor } from "@capacitor/core";
import { recoverMissingSnapshots } from "@/lib/snapshot-history";
import { NativeNotificationSettings } from "./native-notification-settings";
import { NativePrivacySettings } from "./native-privacy-settings";
import { NativeWidgetSettings } from "./native-widget-settings";
import {PortfolioSourceCenter} from "./portfolio-source-center";
import { MarketDataQuality } from "./market-data-quality";
import { Badge, Button, Card, CardContent, GhostButton } from "./ui";

const appBasePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

type PendingHoldingsCsv = {
  preview: HoldingsCsvImportPreview;
};

type PendingHistoricalTradeCsv = {
  fileName: string;
  text: string;
  fallbackAccount: string;
  fallbackMarket: Market | null;
  preview: HistoricalTradeCsvPreview;
};

export function Settings({
  state,
  onChange,
  theme,
  onThemeChange,
  motion="standard",onMotionChange,density="standard",onDensityChange,reading=DEFAULT_READING,onReadingChange,
  layout,
  onLayoutChange,
  homePrefs=DEFAULT_HOME,onHomePrefsChange,
  hasRecoveryBackup = false,
  onRecoveryBackupCleared,
  storageWriteBlocked = false,
  nativeStorageDegraded = false,
  onNavigatePortfolio
}: {
  state: AppState;
  onChange: (state: AppState) => boolean;
  theme: AppTheme;
  onThemeChange: (theme: AppTheme) => void;
  motion?:AppMotion;onMotionChange?:(motion:AppMotion)=>void;
  density?:Density;onDensityChange?:(density:Density)=>void;
  reading?:ReadingPreferences;onReadingChange?:(reading:ReadingPreferences)=>void;
  layout:AppLayout;
  onLayoutChange:(layout:AppLayout)=>void;
  homePrefs?:HomePreferences;onHomePrefsChange?:(prefs:HomePreferences)=>void;
  hasRecoveryBackup?: boolean;
  onRecoveryBackupCleared?: () => void;
  storageWriteBlocked?: boolean;
  nativeStorageDegraded?: boolean;
  onNavigatePortfolio?: (tab: "holdings" | "activity" | "performance") => void;
}) {
  const jsonRef = useRef<HTMLInputElement>(null);
  const restoreGeneration=useRef(0);
  const [settingsFocus,setSettingsFocus]=useState("all");
  const [restorePreview,setRestorePreview]=useState<BackupRestorePreview|null>(null);
  const [restoreAcknowledged,setRestoreAcknowledged]=useState(false);
  const snapshotRef=useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const brokerCsvRef = useRef<HTMLInputElement>(null);
  const tradeCsvRef = useRef<HTMLInputElement>(null);
  const [brokerAccount, setBrokerAccount] = useState("");
  const [pendingHoldingsCsv, setPendingHoldingsCsv] = useState<PendingHoldingsCsv | null>(null);
  const [holdingsImportUndo, setHoldingsImportUndo] = useState<HoldingsImportUndo | null>(null);
  const [tradeAccount, setTradeAccount] = useState("");
  const [tradeMarket, setTradeMarket] = useState<"" | Market>("");
  const [pendingTradeCsv, setPendingTradeCsv] = useState<PendingHistoricalTradeCsv | null>(null);
  const [showAllTradeCsvBatches, setShowAllTradeCsvBatches] = useState(false);
  const [usdDraft, setUsdDraft] = useState<string | null>(null);
  const tradeCsvBatches = historicalTradeCsvBatches(state);
  const visibleTradeCsvBatches = showAllTradeCsvBatches ? tradeCsvBatches : tradeCsvBatches.slice(0, 3);
  const integrity = portfolioDataIntegrity(state, localDateKey());

  function runIntegrityAction(target: DataIntegrityActionTarget) {
    if (target === "historical_csv") {
      setSettingsFocus("data");
      window.requestAnimationFrame(() => {
        const tools=document.getElementById("settings-data");if(tools instanceof HTMLDetailsElement)tools.open=true;
        document.getElementById("historical-trade-csv")?.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      });
      return;
    }

    onNavigatePortfolio?.(target);
  }

  function exportRecoveryBackup() {
    const raw = getRecoveryBackupRaw();
    if (raw === null) {
      toast.error("目前找不到復原備份。");
      return;
    }
    downloadText(
      `portfoliopilot-recovery-raw-${localDateKey()}.txt`,
      raw,
      "text/plain;charset=utf-8"
    );
    toast.success("原始復原資料已匯出");
  }

  function exportCurrentRaw() {
    try {
      const raw = getCurrentStoredRaw();
      if (raw === null) { toast.info("目前沒有可匯出的原始本機資料。"); return; }
      downloadText(`portfoliopilot-current-raw-${localDateKey()}.txt`, raw, "text/plain;charset=utf-8");
      toast.success("目前原始資料已匯出");
    } catch {
      toast.error("瀏覽器拒絕讀取本機資料，請勿清除網站儲存空間。");
    }
  }

  async function removeRecoveryBackup() {
    if (!window.confirm("確定要清除復原備份嗎？系統會先把目前畫面中的有效資料設為新的本機基準，再刪除舊的原始復原副本。此動作無法復原。")) return;

    try {
      if(Capacitor.isNativePlatform())await saveDurableState(state);
      else if(!onChange(state))return;
    } catch {
      toast.error("無法先完成耐久儲存，因此沒有清除復原備份。");
      return;
    }

    if (!clearRecoveryBackup()) {
      toast.error("目前資料已安全儲存，但瀏覽器暫時無法清除舊復原備份。");
      return;
    }

    onRecoveryBackupCleared?.();
    toast.success("目前資料已設為新基準，舊復原備份已清除");
  }

  function exportJson() {
    downloadText(
      `portfoliopilot-backup-${localDateKey()}.json`,
      serializeBackup(state),
      "application/json;charset=utf-8"
    );
    toast.success("JSON 備份已匯出");
  }

  function checkpointBeforeReplacement() {
    try {
      preserveBeforeReplacement(state);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法建立覆蓋前本機備份，已取消操作。");
      return false;
    }
  }

  function exportBeforeReplacement() {
    try {
      const previous = getBeforeReplacementState();
      if (!previous) { toast.info("尚未建立覆蓋前備份。"); return; }
      downloadText(`portfoliopilot-before-replace-${localDateKey()}.json`, serializeBackup(previous), "application/json;charset=utf-8");
      toast.success("已匯出上一次覆蓋前的資料");
    } catch {
      toast.error("無法讀取覆蓋前備份。");
    }
  }

  async function importJson(file?: File) {
    if (!file) return;
    const generation=++restoreGeneration.current;
    setRestorePreview(null);setRestoreAcknowledged(false);
    try {
      const text=await file.text();
      if(generation!==restoreGeneration.current)return;
      setRestorePreview(prepareBackupRestore(state,text,file.name));
    } catch (error) {
      if(generation===restoreGeneration.current)toast.error(error instanceof Error ? error.message : "JSON 格式不正確");
    } finally {
      if (jsonRef.current&&generation===restoreGeneration.current) jsonRef.current.value = "";
    }
  }
  function applyBackupRestore(){
    if(!restorePreview)return;
    try{
      const next=confirmBackupRestore(state,restorePreview,restoreAcknowledged);
      if(!checkpointBeforeReplacement()||!onChange(next))return;
      setRestorePreview(null);setRestoreAcknowledged(false);
      toast.success("JSON 備份已匯入");
    }catch(error){setRestoreAcknowledged(false);toast.error(error instanceof Error?error.message:"無法安全還原");}
  }

  async function importSnapshotHistory(file?:File){
    if(!file)return;
    try{
      const archived=parseBackup(await file.text());
      const result=recoverMissingSnapshots(state,archived,localDateKey());
      if(!result.added.length){toast.info("沒有可補回的歷史日期；既有資料不變。");return;}
      if(!window.confirm("僅補回同一投資組合舊備份中的 "+result.added.length+" 筆歷史淨值（"+result.added[0]!.date+" ～ "+result.added.at(-1)!.date+"）。既有日期衝突 "+result.conflicts.length+" 筆、今日或未來日期 "+result.futureOrToday+" 筆均跳過。持股、交易及匯率設定不匯入。請確認這是同一投資組合的原始備份。"))return;
      if(!checkpointBeforeReplacement()||!onChange(result.state))return;
      toast.success("已補回 "+result.added.length+" 筆歷史淨值");
    }catch(error){toast.error(error instanceof Error?error.message:"無法讀取歷史淨值");}
    finally{if(snapshotRef.current)snapshotRef.current.value="";}
  }

  function exportCsv() {
    downloadText(
      `portfoliopilot-holdings-${localDateKey()}.csv`,
      holdingsToCsv(state.holdings),
      "text/csv;charset=utf-8"
    );
    toast.success("持股 CSV 已匯出");
  }

  async function prepareHoldingsCsvFile(file?: File) {
    if (!file) return;
    try {
      const incoming = parseHoldingsCsv(await file.text());
      const preview = previewHoldingsImport(state, "holdings", file.name, incoming);
      setPendingHoldingsCsv({ preview });
      toast.success(`已驗證 ${preview.importedCount} 筆持股，請先確認預覽`);
    } catch (error) {
      setPendingHoldingsCsv(null);
      toast.error(error instanceof Error ? error.message : "持股 CSV 格式不正確");
    } finally {
      if (csvRef.current) csvRef.current.value = "";
    }
  }

  async function prepareBrokerInventoryCsvFile(file?: File) {
    if (!file) return;
    const account = brokerAccount.trim();
    if (!account) {
      toast.error("請先填寫預設匯入帳戶名稱");
      if (brokerCsvRef.current) brokerCsvRef.current.value = "";
      return;
    }
    try {
      const [text, quotes, revenue] = await Promise.all([
        file.text(),
        loadBundledTwQuotes(),
        loadBundledRevenue()
      ]);
      const catalog = buildHoldingLookupCatalog(quotes, revenue);
      const incoming = parseTaiwanBrokerInventoryCsv(text, account, catalog);
      const preview = previewHoldingsImport(state, "broker", file.name, incoming);
      setPendingHoldingsCsv({ preview });
      toast.success(`已驗證 ${preview.importedCount} 筆券商庫存，請先確認預覽`);
    } catch (error) {
      setPendingHoldingsCsv(null);
      toast.error(error instanceof Error ? error.message : "無法驗證券商庫存 CSV");
    } finally {
      if (brokerCsvRef.current) brokerCsvRef.current.value = "";
    }
  }

  function confirmHoldingsCsvImport() {
    const pending = pendingHoldingsCsv;
    if (!pending) return;
    const preview = pending.preview;
    if (!window.confirm(
      `確認套用「${preview.fileName}」？\n新增 ${preview.newCount} 筆、覆蓋 ${preview.replacedCount} 筆、資料相同 ${preview.unchangedCount} 筆。\n\n持股將從 ${preview.beforeCount} 筆變為 ${preview.afterCount} 筆。原始交易紀錄不變。\n\n建議先下載 JSON 備份。`
    )) return;
    try {
      const before = state;
      const next = commitHoldingsImport(before, preview);
      if (!onChange(next)) return;
      setHoldingsImportUndo(createHoldingsImportUndo(before, next, preview));
      setPendingHoldingsCsv(null);
      toast.success(`已匯入 ${preview.importedCount} 筆，新增 ${preview.newCount}、覆蓋 ${preview.replacedCount}`);
    } catch (error) {
      setPendingHoldingsCsv(null);
      toast.error(error instanceof Error ? error.message : "匯入前重新驗證失敗，請重新選擇檔案");
    }
  }

  function undoLatestHoldingsCsvImport() {
    const checkpoint = holdingsImportUndo;
    if (!checkpoint) return;
    if (csvImportStateSignature(state) !== checkpoint.afterSignature) {
      toast.error("匯入後已有其他修改，無法安全撤銷；請先匯出目前資料後手動比對備份。");
      setHoldingsImportUndo(null);
      return;
    }
    if (!window.confirm(
      `確定撤銷「${checkpoint.fileName}」的這次持股／庫存 CSV 匯入？\n\n僅在匯入後沒有其他資料變更時才能撤銷；原始交易紀錄不會被修改。`
    )) return;
    try {
      const restored = undoHoldingsImport(state, checkpoint);
      if (!onChange(restored)) return;
      setHoldingsImportUndo(null);
      toast.success("已撤銷最近一次持股／庫存 CSV 匯入");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全撤銷 CSV 匯入");
    }
  }


  async function prepareHistoricalTradeCsvFile(file?: File) {
    if (!file) return;

    try {
      const text = await file.text();
      const fallbackAccount = tradeAccount.trim();
      const fallbackMarket = tradeMarket || null;
      const base = state.dataMode === "demo" ? emptyState : state;
      const preview = previewHistoricalTradeCsv(
        base,
        text,
        fallbackAccount,
        fallbackMarket,
        file.name
      );

      setPendingTradeCsv({
        fileName: file.name,
        text,
        fallbackAccount,
        fallbackMarket,
        preview
      });
      toast.success(`已驗證 ${preview.importedCount} 筆歷史買賣，請先檢查預覽`);
    } catch (error) {
      setPendingTradeCsv(null);
      toast.error(error instanceof Error ? error.message : "無法驗證歷史成交 CSV");
    } finally {
      if (tradeCsvRef.current) tradeCsvRef.current.value = "";
    }
  }

  function confirmHistoricalTradeCsvImport() {
    if (!pendingTradeCsv) return;

    try {
      const base = state.dataMode === "demo" ? emptyState : state;
      const result = importHistoricalTradeCsv(
        base,
        pendingTradeCsv.text,
        pendingTradeCsv.fallbackAccount,
        pendingTradeCsv.fallbackMarket,
        pendingTradeCsv.fileName
      );

      if (!onChange({ ...result.state, dataMode: "personal" })) return;
      setPendingTradeCsv(null);
      toast.success(`已補登 ${result.importedCount} 筆歷史買賣，目前持股與現金未變動`);
    } catch (error) {
      setPendingTradeCsv(null);
      toast.error(error instanceof Error ? error.message : "匯入前重新驗證失敗，請重新選擇 CSV");
    }
  }

  function exportHistoricalTradeCsvBatch(batch: HistoricalTradeCsvBatchSummary) {
    try {
      const csv = historicalTradeCsvBatchToCsv(state, batch.importBatchId);
      const sourceStem = (batch.sourceFileNames[0] ?? batch.importBatchId)
        .replace(/\.csv$/i, "")
        .replace(/[^0-9A-Za-z\u4e00-\u9fff._-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 100) || "historical-trades";

      downloadText(
        `portfoliopilot-audit-${sourceStem}.csv`,
        csv,
        "text/csv;charset=utf-8"
      );
      toast.success(`已匯出 ${batch.remainingCount} 筆歷史成交稽核 CSV`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法匯出歷史成交 CSV 批次");
    }
  }

  function undoHistoricalTradeCsvImport(batch: HistoricalTradeCsvBatchSummary) {
    if (!window.confirm(
      `確定撤銷這批 ${batch.remainingCount} 筆歷史成交 CSV 嗎？日期範圍 ${batch.firstDate}～${batch.lastDate}。只會刪除這批 Ledger-only 交易日誌，不會修改目前持股或現金。`
    )) return;

    try {
      const next = undoHistoricalTradeCsvBatch(state, batch.importBatchId);
      if (!onChange(next)) return;
      toast.success(`已撤銷 ${batch.remainingCount} 筆歷史成交 CSV，持股與現金未變動`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "無法安全撤銷歷史成交 CSV 批次");
    }
  }

  return (
    <div className="pp-settings-grid grid gap-3 lg:grid-cols-2 items-start" data-settings-focus={settingsFocus} data-settings-pending={Boolean(pendingHoldingsCsv||pendingTradeCsv||holdingsImportUndo||restorePreview)}>
      <div className="lg:col-span-2 flex gap-1 overflow-x-auto rounded-xl border border-current/10 p-1" role="group" aria-label="設定分類捷徑">{([["all","全部"],["appearance","外觀與版型"],["trust","資料狀態"],["data","備份與匯入"],["device","裝置"],["fx","匯率"],["danger","資料重設"]] as const).map(([id,label])=><button type="button" key={id} aria-pressed={settingsFocus===id} className={"min-h-11 shrink-0 rounded-lg px-3 text-xs font-medium "+(settingsFocus===id?"bg-black/8 dark:bg-white/10":"pp-readable-muted")} onClick={()=>{setSettingsFocus(id);if(id==="data"||id==="device"||id==="fx"||id==="danger"){const target=document.getElementById("settings-"+id);if(target instanceof HTMLDetailsElement)target.open=true;}window.scrollTo({top:0,behavior:"instant"});}}>{label}</button>)}</div>
      {settingsFocus!=="all"&&settingsFocus!=="data"&&(pendingHoldingsCsv||pendingTradeCsv||restorePreview)&&<p role="status" className="lg:col-span-2 pp-status-panel p-2 text-xs">尚有匯入或還原預覽，備份與匯入區保持顯示。</p>}
      <Card id="settings-appearance" data-settings-section="appearance" className="pp-section-anchor min-w-0">
        <CardContent className="space-y-3 p-4 md:p-5">
          <div>
            <h2 className="text-lg font-semibold">外觀主題</h2>
          </div>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="外觀主題">
            {APP_THEME_MODES.map((mode) => {
              const swatch = APP_THEME_SWATCHES[mode];
              const active = theme === mode;
              return (
                <button key={mode} type="button" aria-pressed={active} onClick={() => onThemeChange(mode)}
                  className={`theme-choice min-w-0 rounded-xl border p-2 text-left transition sm:p-3 ${active ? "border-[#456b58] bg-[#e7f1e9] dark:border-[#a7d8b8]/70 dark:bg-[#173426]" : "border-black/10 bg-black/[.018] hover:border-black/25 dark:border-white/10 dark:bg-white/[.025] dark:hover:border-white/25"}`}>
                  <span aria-hidden="true" className="flex h-12 items-center gap-2 rounded-lg border border-black/10 px-2 shadow-sm dark:border-white/10" style={{ backgroundColor: swatch.background }}>
                    <span className="h-7 w-8 rounded-md border border-white/10" style={{ backgroundColor: swatch.surface }} />
                    <span className="h-1.5 w-5 rounded-full" style={{ backgroundColor: swatch.accent }} />
                    <span className="ml-auto h-1.5 w-2 rounded-full" style={{ backgroundColor: swatch.positive }} />
                  </span>
                  <span className="mt-2 block truncate text-xs font-semibold sm:text-sm">{APP_THEME_LABELS[mode]}</span>
                  <span className="mt-1 block text-[10px] pp-readable-muted">{active ? "✓ 使用中" : mode === "tradescope" ? "黑金 / 漲綠跌紅" : mode === "dark" ? "墨綠深色" : "柔和淺色"}</span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>
      <Card id="settings-layout" data-settings-section="appearance" className="pp-section-anchor min-w-0">
        <CardContent className="space-y-3 p-4 md:p-5">
          <h2 className="text-lg font-semibold">介面版型</h2>
          <p className="text-xs leading-5 opacity-65">只改變畫面與導覽，保留持股、交易、自選、配色及所有設定。可隨時切回。</p>
          <div role="group" aria-label="介面版型" className="grid grid-cols-2 gap-2">
            {APP_LAYOUT_MODES.map(mode=><button key={mode} type="button" aria-pressed={layout===mode} onClick={()=>onLayoutChange(mode)} className="layout-choice min-w-0 rounded-xl border border-current/15 p-3 text-left" data-layout-choice={mode}>
              <span aria-hidden="true" className="layout-preview">
                <span className="layout-preview-header"/><span className={mode==="workbench"?"layout-preview-workbench":"layout-preview-classic"}><i/><i/><i/></span><span className="layout-preview-nav"><i/><i/><i/><i/><i/></span>
              </span>
              <span className="mt-2 block font-semibold">{APP_LAYOUT_LABELS[mode]}</span>
              <span className="mt-1 block text-xs leading-5 opacity-70">{mode==="classic"?"原有功能分類與卡片":"今日、資產、探索、自選、紀錄"}</span>
              <span className="mt-1 block text-xs font-medium">{layout===mode?"✓ 使用中":"選用此版型"}</span>
            </button>)}
          </div>
          {onDensityChange&&<div className="space-y-1 border-t border-current/10 pt-2"><p className="text-sm font-semibold">資訊密度</p><div role="group" aria-label="資訊密度" className="grid grid-cols-3 gap-1">{DENSITIES.map(mode=><button key={mode} type="button" aria-pressed={density===mode} onClick={()=>onDensityChange(mode)} className={"min-h-11 rounded-lg border border-current/10 text-sm font-medium "+(density===mode?"bg-black/8 dark:bg-white/10":"pp-readable-muted")}>{DENSITY_LABELS[mode]}</button>)}</div><p className="text-xs pp-readable-muted">{EXPERIENCE[density].description} 仍可自行切換細項，不縮小觸控區域。</p></div>}
          {onReadingChange&&<div className="space-y-2 border-t border-current/10 pt-3" data-testid="reading-preferences"><h3 className="text-sm font-semibold">閱讀舒適度</h3><div role="group" aria-label="文字大小" className="grid grid-cols-4 gap-1">{TEXT_SCALES.map(scale=><button key={scale} type="button" aria-pressed={reading.textScale===scale} className="pp-reading-choice" onClick={()=>onReadingChange({...reading,textScale:scale})}>{scale}%</button>)}</div><p className="text-xs pp-readable-muted">文字大小獨立於閱覽模式；較大文字可能需要更多垂直空間。</p><label className="block text-sm font-medium">漲跌色慣例<select aria-label="漲跌色慣例" className="field mt-1" value={reading.pnlScheme} onChange={e=>onReadingChange({...reading,pnlScheme:e.target.value as ReadingPreferences["pnlScheme"]})}>{PNL_SCHEMES.map(scheme=><option key={scheme} value={scheme}>{PNL_LABELS[scheme]}</option>)}</select></label><div className="pp-reading-preview" aria-label="漲跌色示意，非即時金融數據"><span className="wb-price-up">▲ +2.35%</span><span className="wb-price-down">▼ −1.28%</span><span className="pp-readable-muted">— 0.00%</span></div><p className="text-xs pp-readable-muted">漲跌仍保留正負號；成功、警告與錯誤不隨金融漲跌色改變。</p></div>}
          {onMotionChange&&<div className="space-y-1 border-t border-current/10 pt-2"><p className="text-sm font-semibold">介面動畫</p><div role="group" aria-label="介面動畫" className="grid grid-cols-3 gap-1">{APP_MOTION_MODES.map(mode=><button key={mode} type="button" aria-pressed={motion===mode} onClick={()=>onMotionChange(mode)} className={"min-h-11 rounded-lg border border-current/10 text-sm font-medium "+(motion===mode?"bg-black/8 dark:bg-white/10":"pp-readable-muted")}>{APP_MOTION_LABELS[mode]}</button>)}</div><p className="text-xs pp-readable-muted">尊重裝置的減少動態效果設定。</p></div>}
          {onHomePrefsChange&&<HomeModuleSettings prefs={homePrefs} onChange={onHomePrefsChange} focused={layout==="workbench"}/>}
        </CardContent>
      </Card>
      {hasRecoveryBackup || storageWriteBlocked || nativeStorageDegraded ? (
        <Card className="lg:col-span-2">
          <CardContent>
            <div className="flex items-start gap-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#f5ece1] text-[#7d5729] dark:bg-[#382817] dark:text-[#e5bd86]">
                <AlertTriangle size={19} />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">
                  {storageWriteBlocked
                    ? "本機資料需要人工處理"
                    : nativeStorageDegraded
                      ? "Native 耐久儲存需要注意"
                      : "本機資料復原備份"}
                </h3>
                <p className="mt-2 text-sm leading-6 pp-readable-muted">
                  {storageWriteBlocked
                    ? "目前本機快取無法安全寫入，因此 PortfolioPilot 已停止套用新變更，避免覆蓋原始資料。"
                    : nativeStorageDegraded
                      ? "目前畫面仍保有 WebView 本機快取，但 Capacitor Preferences 耐久副本暫時無法確認寫入。先匯出 JSON 可避免在裝置清理 WebView 資料時失去最後一份可攜備份。"
                      : "系統曾偵測到本機資料無法通過目前 schema 驗證，已另外保留當時的原始內容。現在使用中的資料不會把這份副本一起刪掉。"}
                </p>
                {storageWriteBlocked ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button onClick={exportCurrentRaw}><Download size={16} />匯出目前原始資料</Button>
                    {!hasRecoveryBackup ? <GhostButton onClick={exportRecoveryBackup}><DatabaseBackup size={16} />檢查舊復原備份</GhostButton> : null}
                  </div>
                ) : null}
                {hasRecoveryBackup || nativeStorageDegraded ? (
                  <div className="mt-4 flex flex-wrap gap-2">
                    {hasRecoveryBackup ? (
                      <>
                        <Button onClick={exportRecoveryBackup}><Download size={16} />匯出原始復原檔</Button>
                        <GhostButton onClick={() => void removeRecoveryBackup()}><Trash2 size={16} />清除復原備份</GhostButton>
                      </>
                    ) : null}
                    {nativeStorageDegraded ? (
                      <GhostButton onClick={exportJson}><DatabaseBackup size={16} />匯出 JSON 備份</GhostButton>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}
      <Card id="settings-trust" data-settings-section="trust" className="pp-section-anchor lg:col-span-2">
        <CardContent>
          <div className="flex items-start gap-3">
            <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${
              integrity.warningCount
                ? "bg-[#f5ece1] text-[#7d5729] dark:bg-[#382817] dark:text-[#e5bd86]"
                : "bg-[#e6f1e9] text-[#27563b] dark:bg-[#173426] dark:text-[#a8dab8]"
            }`}>
              {integrity.warningCount ? <CircleAlert size={19} /> : <ShieldCheck size={19} />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">資料可信度中心</h3>
                {integrity.warningCount ? (
                  <span className="rounded-full bg-[#f5ece1] px-2.5 py-1 text-xs font-semibold text-[#7d5729] dark:bg-[#382817] dark:text-[#e5bd86]">
                    {integrity.warningCount} 類需要檢查
                  </span>
                ) : (
                  <span className="rounded-full bg-[#e6f1e9] px-2.5 py-1 text-xs font-semibold text-[#27563b] dark:bg-[#173426] dark:text-[#a8dab8]">
                    無立即警告
                  </span>
                )}
                {integrity.infoCount ? (
                  <span className="rounded-full bg-black/5 px-2.5 py-1 text-xs font-semibold text-black/50 dark:bg-white/8 dark:text-white/50">
                    {integrity.infoCount} 類已知限制
                  </span>
                ) : null}
              </div>
              <p className="mt-2 max-w-3xl text-sm leading-6 pp-readable-muted">
                檢查個人資料完整性與市場行情品質。
              </p>

              {integrity.items.length ? (
                <details key={integrity.warningCount ? "attention" : "healthy"} open={integrity.warningCount > 0 ? true : undefined}
                  className="mt-3 rounded-xl border border-black/8 px-3 py-2.5 text-xs dark:border-white/10" data-ux-role="settings-integrity-details">
                  <summary className="min-h-8 cursor-pointer font-semibold">
                    {integrity.warningCount ? `展開核對 ${integrity.warningCount} 類需要處理的資料問題` : `查看 ${integrity.infoCount} 項資料限制與細節`}
                  </summary>
                <div className="mt-3 grid gap-2 md:grid-cols-2">
                  {integrity.items.map((item) => (
                    <div key={item.id} className="rounded-2xl border border-black/6 bg-black/[.018] p-3.5 dark:border-white/8 dark:bg-white/[.025]">
                      <div className="flex items-start gap-2.5">
                        <div className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                          item.severity === "warning"
                            ? "bg-[#f5ece1] text-[#7d5729] dark:bg-[#382817] dark:text-[#e5bd86]"
                            : "bg-black/5 text-black/45 dark:bg-white/8 dark:text-white/45"
                        }`}>
                          {item.severity === "warning" ? <CircleAlert size={14} /> : <Info size={14} />}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">{item.title}</p>
                          <p className="mt-1 text-xs leading-5 pp-readable-muted">{item.detail}</p>
                          <p className="mt-1 text-[11px] font-semibold pp-readable-muted">
                            影響 {item.count.toLocaleString()} 筆
                          </p>
                          {item.examples.length ? (
                            <div className="mt-2 space-y-1">
                              {item.examples.map((example) => (
                                <p key={example} className="truncate rounded-lg bg-black/[.035] px-2 py-1 text-[11px] text-black/48 dark:bg-white/[.05] dark:text-white/48">
                                  {example}
                                </p>
                              ))}
                              {item.count > item.examples.length ? (
                                <p className="px-1 text-[10px] text-black/30 dark:text-white/30">
                                  另有 {(item.count - item.examples.length).toLocaleString()} 筆未展開
                                </p>
                              ) : null}
                            </div>
                          ) : null}
                          <GhostButton
                            className="mt-3 h-9 min-h-9 px-3 text-xs"
                            onClick={() => runIntegrityAction(item.action.target)}
                          >
                            {item.action.label}<ArrowRight size={14} />
                          </GhostButton>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                </details>
              ) : (
                <div className="mt-3 rounded-xl border border-[#6c8c79]/20 bg-[#edf2ee] px-4 py-3 text-sm leading-6 text-[#335b46] dark:border-[#6c8c79]/18 dark:bg-[#17201b] dark:text-[#a8dab8]">
                  目前檢查項目未發現立即警告（含日期、行情來源、交易金額與成本、股數、績效邊界及快照）。這不代表券商成交或歷史資料已全部核對。
                </div>
              )}
              <MarketDataQuality />
              <PortfolioSourceCenter state={state}/>
            </div>
          </div>
        </CardContent>
      </Card>

      <details id="settings-device" data-settings-section="device" className="pp-section-anchor lg:col-span-2 rounded-xl border border-black/8 p-2 dark:border-white/10" data-ux-role="settings-device-support">
        <summary className="flex min-h-11 cursor-pointer items-center px-2 text-sm font-semibold">裝置功能、隱私與支援</summary>
        <div className="mt-2 grid gap-3 lg:grid-cols-2">
          <Card className="lg:col-span-2"><CardContent>
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#edf2ee] text-[#335b46] dark:bg-[#17201b] dark:text-[#a8dab8]">
              <DatabaseBackup size={19} />
            </div>
            <div>
              <h3 className="font-semibold">零成本本機模式</h3>
              <p className="mt-2 max-w-2xl text-sm leading-6 pp-readable-muted">
                持股、交易、筆記與快照只儲存在本機。
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <NativeNotificationSettings state={state} />
      <NativePrivacySettings />
      <NativeWidgetSettings state={state} />

      <Card className="lg:col-span-2">
        <CardContent>
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#edf2ee] text-[#335b46] dark:bg-[#17201b] dark:text-[#a8dab8]">
              <LifeBuoy size={19} />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">支援與隱私</h3>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={`${appBasePath}/privacy/`}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-black/8 px-3 text-sm font-semibold dark:border-white/10"
                >
                  <ShieldCheck size={15} />隱私權政策
                </a>
                <a
                  href={`${appBasePath}/support/`}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-black/8 px-3 text-sm font-semibold dark:border-white/10"
                >
                  <ExternalLink size={15} />技術支援
                </a>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

        </div>
      </details>

      <div data-settings-section="data" className="lg:col-span-2 grid gap-2" data-ux-role="settings-backup-entry">
        <Button onClick={exportJson}><Download size={16} />匯出完整 JSON 備份</Button>
        <p className="text-xs pp-readable-muted">換手機或匯入前請備份；資料僅存於本機。</p>
      </div>
      <details id="settings-data" data-settings-section="data" className="pp-section-anchor lg:col-span-2 rounded-xl border border-black/8 p-2 dark:border-white/10" data-ux-role="settings-data-tools"
        open={pendingHoldingsCsv || pendingTradeCsv || holdingsImportUndo || restorePreview ? true : undefined}>
        <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-2 text-sm font-semibold">
          <span>資料匯入／匯出與 CSV 工具</span>
          <span className="text-xs font-normal pp-readable-muted">JSON · 持股 · 券商 · 交易</span>
        </summary>
        <div className="mt-2 grid gap-3 lg:grid-cols-2">
          <Card className="lg:col-span-2"><CardContent>
          <h3 className="font-semibold">完整備份</h3>
          <p className="mt-2 text-sm leading-6 pp-readable-muted">
            完整備份包含持股、交易、設定及歷史快照；匯入時驗證格式。可只從同一投資組合的舊備份補回缺失的歷史日期，不覆蓋已存在快照。覆蓋、清空或載入示範資料前會保留一份本機副本；清除瀏覽器資料仍會一併刪除，請另行下載。
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <GhostButton onClick={() => jsonRef.current?.click()} disabled={storageWriteBlocked}><Upload size={16} />匯入 JSON</GhostButton>
            <GhostButton onClick={exportBeforeReplacement}><DatabaseBackup size={16} />匯出上次覆蓋前備份</GhostButton>
            <GhostButton onClick={()=>snapshotRef.current?.click()} disabled={storageWriteBlocked}><Upload size={16}/>僅補回歷史淨值</GhostButton>
            <input ref={snapshotRef} type="file" accept="application/json,.json" className="hidden" onChange={e=>void importSnapshotHistory(e.target.files?.[0])}/>
            <input ref={jsonRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => importJson(e.target.files?.[0])} />
          </div>
          {restorePreview?<section className="mt-4 space-y-3 rounded-xl border border-current/15 p-3" data-testid="backup-restore-preview">
            <h4 className="font-semibold">還原前比較 · {restorePreview.fileName}</h4>
            <p className="text-xs pp-readable-muted">格式版本 {restorePreview.version} · {restorePreview.exportedAt??"匯出時間未提供"}。格式已驗證，尚未寫入；不代表所有歷史交易均已核對。</p>
            <div className="space-y-1 text-xs">{restorePreview.rows.map(row=><div key={row.label} className="flex flex-wrap items-center justify-between gap-2 border-b border-current/10 py-2"><strong>{row.label}</strong><span className="tabular-nums">{row.before} → {row.after} 筆{row.added||row.removed||row.changed?<span className="block text-right">新增 {row.added} · 移除 {row.removed} · 變更 {row.changed}</span>:null}</span></div>)}</div>
            <p className="text-xs">參考匯率 {restorePreview.beforeFx} → {restorePreview.afterFx}；資料模式 {restorePreview.beforeMode==="demo"?"示範":"個人"} → {restorePreview.afterMode==="demo"?"示範":"個人"}。{restorePreview.activeStrategyChanged?"作用中策略將變更。":""}</p>
            {restorePreview.missingFields.length>0?<p className="text-xs">備份缺少部分可選／舊版欄位：{restorePreview.missingFields.join("、")}。還原將依相容格式處理，不保留目前該欄位。</p>:null}
            {restorePreview.identical?<p role="status" className="text-sm">備份與目前資料相同，不需還原。</p>:<label className="flex min-h-11 items-start gap-2 text-xs"><input className="mt-1" type="checkbox" checked={restoreAcknowledged} onChange={e=>setRestoreAcknowledged(e.target.checked)}/>我了解這會完整覆蓋目前投資資料，不是合併；已核對備份來源與移除項目。</label>}
            <div className="flex flex-wrap gap-2"><GhostButton onClick={exportJson}>先下載目前備份</GhostButton><GhostButton onClick={()=>{setRestorePreview(null);setRestoreAcknowledged(false);}}>取消還原</GhostButton><Button disabled={!restoreAcknowledged||restorePreview.identical||storageWriteBlocked} onClick={applyBackupRestore}>確認覆蓋還原</Button></div>
            <p className="text-xs pp-readable-muted">確認前會再次核對本機資料版本，並保留覆蓋前本機副本。介面外觀等獨立裝置偏好不在這份投資備份內。</p>
          </section>:null}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <h3 className="font-semibold">持股 CSV</h3>
          <p className="mt-2 text-sm leading-6 pp-readable-muted">
            可用試算表編輯；依市場、代號及帳戶合併持股。
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={exportCsv}><FileSpreadsheet size={16} />匯出 CSV</Button>
            <GhostButton onClick={() => csvRef.current?.click()}><Upload size={16} />選擇 CSV 預覽</GhostButton>
            <details className="w-full rounded-xl border border-black/8 px-3 py-2 text-xs dark:border-white/10">
              <summary className="min-h-8 cursor-pointer font-semibold">CSV 格式說明與下載範本</summary>
              <div className="mt-2"><GhostButton onClick={() => downloadText("portfoliopilot-holdings-template.csv", csvTemplate(), "text/csv;charset=utf-8")}>下載範本</GhostButton></div>
            </details>
            <input ref={csvRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => void prepareHoldingsCsvFile(e.target.files?.[0])} />
          </div>
        </CardContent>
      </Card>


      <Card>
        <CardContent>
          <h3 className="font-semibold">台灣券商庫存 CSV</h3>
          <p className="mt-2 text-sm leading-6 pp-readable-muted">
            支援券商庫存 CSV，需包含證券代號、股數與平均成本；其餘資料以官方快取補齊。
          </p>
          <div className="mt-4 rounded-2xl border border-black/6 bg-black/[.018] p-3.5 text-xs leading-5 text-black/45 dark:border-white/8 dark:bg-white/[.025] dark:text-white/45">
            若同一代號在不同市場出現、官方標的找不到、數值無效或檔案內有重複庫存，整份匯入會停止，不會猜測或寫入部分資料。成交明細 CSV 因沒有平均成本也會被拒絕。
          </div>
          <label className="mt-4 block text-xs font-semibold pp-readable-muted">預設匯入帳戶名稱</label>
          <input
            className="field mt-2"
            value={brokerAccount}
            onChange={(event) => { setBrokerAccount(event.target.value); setPendingHoldingsCsv(null); }}
            placeholder="例如：永豐證券、國泰證券-A"
          />
          <p className="mt-2 text-xs leading-5 pp-readable-muted">
            若 CSV 本身有帳戶／帳號欄位，會優先使用檔案中的值；否則套用這個名稱。
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button disabled={!brokerAccount.trim()} onClick={() => brokerCsvRef.current?.click()}>
              <Upload size={16} />選擇券商 CSV 預覽
            </Button>
            <input
              ref={brokerCsvRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => void prepareBrokerInventoryCsvFile(event.target.files?.[0])}
            />
          </div>
        </CardContent>
      </Card>

      {pendingHoldingsCsv ? (
        <Card className="lg:col-span-2" id="holding-csv-import-preview">
          <CardContent>
            <p className="text-xs font-semibold uppercase tracking-[.12em] pp-readable-muted">CSV import preview · 匯入前預覽</p>
            <h3 className="mt-1 break-all text-lg font-semibold">
              {pendingHoldingsCsv.preview.fileName} · {pendingHoldingsCsv.preview.source === "broker" ? "券商庫存" : "一般持股"}
            </h3>
            <p className="mt-2 text-xs leading-5 pp-readable-muted">
              以下為在本機驗證後的預估變動，目前尚未寫入。以「市場＋代號＋帳戶」合併；既有交易／現金流不會被改動。
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([
                ["新增", pendingHoldingsCsv.preview.newCount],
                ["覆蓋", pendingHoldingsCsv.preview.replacedCount],
                ["相同", pendingHoldingsCsv.preview.unchangedCount],
                ["匯入後總筆數", pendingHoldingsCsv.preview.afterCount]
              ] as const).map(([label, count]) => (
                <div key={label} className="rounded-xl bg-black/[.025] p-3 dark:bg-white/[.035]">
                  <p className="text-xs pp-readable-muted">{label}</p>
                  <strong className="mt-1 block text-lg tabular-nums">{count}</strong>
                </div>
              ))}
            </div>
            <p className="mt-4 text-sm font-semibold">數量、價格與成本差異</p>
            <div className="mt-2 space-y-2">
              {pendingHoldingsCsv.preview.changes.slice(0, 8).map((row) => (
                <div key={row.key} className="min-w-0 rounded-xl border border-black/7 p-3 text-xs dark:border-white/8">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="min-w-0 break-words">{row.label} · {row.account}</strong>
                    <Badge tone={row.kind === "replace" ? "warn" : row.kind === "new" ? "good" : "neutral"}>
                      {row.kind === "replace" ? "覆蓋" : row.kind === "new" ? "新增" : "相同"}
                    </Badge>
                  </div>
                  <p className="mt-2 break-words leading-5 pp-readable-muted">
                    股數 {row.beforeQuantity === null ? "—" : row.beforeQuantity} → {row.afterQuantity}
                    {" · "}價格 {row.beforePrice === null ? "—" : row.beforePrice} → {row.afterPrice}
                    {" · "}均價 {row.beforeAverageCost === null ? "—" : row.beforeAverageCost} → {row.afterAverageCost}
                  </p>
                </div>
              ))}
            </div>
            {pendingHoldingsCsv.preview.changes.length > 8 ? (
              <details className="mt-3 rounded-xl border border-black/7 p-3 dark:border-white/8">
                <summary className="min-h-11 cursor-pointer text-xs font-semibold">
                  展開其餘 {pendingHoldingsCsv.preview.changes.length - 8} 筆
                </summary>
                <div className="mt-2 space-y-2">
                  {pendingHoldingsCsv.preview.changes.slice(8).map((row) => (
                    <div key={row.key} className="rounded-lg bg-black/[.025] p-3 text-xs dark:bg-white/[.035]">
                      <strong className="break-words">{row.label} · {row.account}</strong>
                      <p className="mt-1 leading-5">
                        {row.kind === "replace" ? "覆蓋" : row.kind === "new" ? "新增" : "相同"}
                        {" · "}股數 {row.beforeQuantity ?? "—"} → {row.afterQuantity}
                        {" · "}現價 {row.beforePrice ?? "—"} → {row.afterPrice}
                        {" · "}均價 {row.beforeAverageCost ?? "—"} → {row.afterAverageCost}
                      </p>
                    </div>
                  ))}
                </div>
              </details>
            ) : null}
            <p className="mt-3 text-xs leading-5 pp-readable-muted">
              注意：覆蓋會取代該部位的名稱、類別、價格、成本和價格來源；CSV 不會自動還原交易造成的庫存差異。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button type="button" onClick={confirmHoldingsCsvImport}>
                <Upload size={16} />確認套用 {pendingHoldingsCsv.preview.importedCount} 筆
              </Button>
              <GhostButton type="button" onClick={exportJson}><DatabaseBackup size={16} />先匯出 JSON 備份</GhostButton>
              <GhostButton type="button" onClick={() => setPendingHoldingsCsv(null)}>取消預覽</GhostButton>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {holdingsImportUndo ? (
        <Card className="lg:col-span-2">
          <CardContent>
            <h3 className="font-semibold">最近一次持股 CSV 匯入 · 一步撤銷</h3>
            <p className="mt-2 text-xs leading-5 pp-readable-muted">
              {holdingsImportUndo.fileName}，共 {holdingsImportUndo.importedCount} 筆。
              這是目前頁面保留的一次性復原點；離開或重新整理頁面後，請使用下載的 JSON 備份還原。
              若匯入後有其他持股、交易或設定異動，為保護新資料將拒絕撤銷。
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <GhostButton onClick={() => downloadText(
                `portfoliopilot-before-csv-${localDateKey()}.json`,
                serializeBackup(holdingsImportUndo.before),
                "application/json;charset=utf-8"
              )}>
                <Download size={16} />匯出匯入前 JSON
              </GhostButton>
              <Button onClick={undoLatestHoldingsCsvImport} disabled={csvImportStateSignature(state) !== holdingsImportUndo.afterSignature}>
                <RotateCcw size={16} />撤銷這次匯入
              </Button>
            </div>
            {csvImportStateSignature(state) !== holdingsImportUndo.afterSignature ? (
              <p role="status" className="mt-2 text-xs text-[#8b6538] dark:text-[#d4ad7c]">
                本機資料已變動，安全撤銷已停用；先備份並人工核對差異。
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <Card id="historical-trade-csv" className="scroll-mt-24 lg:col-span-2">
        <CardContent>
          <h3 className="font-semibold">歷史買賣 CSV</h3>
          <p className="mt-2 max-w-3xl text-sm leading-6 pp-readable-muted">
            批次補登過去的股票／ETF 成交明細。所有列都走 V0.65 Ledger-only：不修改今天持股、不修改今天現金，也不推算已實現損益；只有 CSV 明確提供的 fee / tax 會進成本透明化。
          </p>
          <div className="mt-4 rounded-2xl border border-black/6 bg-black/[.018] p-3.5 text-xs leading-5 text-black/45 dark:border-white/8 dark:bg-white/[.025] dark:text-white/45">
            必要欄位：成交日期、買賣別、證券代號、成交股數、成交價、手續費、交易稅。市場／幣別與帳戶可放在 CSV，也可用下方 fallback；美股每列必須有可確認的歷史 USD/TWD。任一列錯誤時整份停止，不會部分寫入。
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold pp-readable-muted">預設市場（CSV 有市場／幣別時會覆蓋）</label>
              <select className="field mt-2" value={tradeMarket} onChange={(event) => {
                setTradeMarket(event.target.value as "" | Market);
                setPendingTradeCsv(null);
              }}>
                <option value="">不指定，要求 CSV 自行提供</option>
                <option value="TW">台股 · TWD</option>
                <option value="US">美股 · USD</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold pp-readable-muted">預設帳戶（CSV 有帳戶時會優先使用）</label>
              <input
                className="field mt-2"
                value={tradeAccount}
                onChange={(event) => {
                  setTradeAccount(event.target.value);
                  setPendingTradeCsv(null);
                }}
                placeholder="例如：永豐證券、IBKR"
              />
            </div>
          </div>
          <p className="mt-3 text-xs leading-5 pp-readable-muted">
            若券商檔有成交序號，系統會用「市場＋帳戶＋成交序號」建立穩定 fingerprint；沒有成交序號時則用完整成交內容與同內容出現次序建立 fingerprint。再次匯入同一批資料會 fail closed，避免重複計入。
          </p>
          {tradeCsvBatches.length ? (
            <div className="mt-5 rounded-2xl border border-black/6 bg-black/[.018] p-4 dark:border-white/8 dark:bg-white/[.025]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">CSV 匯入批次歷史</p>
                  <p className="mt-1 text-xs leading-5 pp-readable-muted">
                    目前有 {tradeCsvBatches.length} 批可辨識的 V0.68+ 歷史成交匯入；任一批都可獨立撤銷。
                  </p>
                  <p className="mt-1 text-[11px] leading-5 pp-readable-muted">
                    撤銷只刪除該 batch 剩餘的 Ledger-only 歷史交易，不碰今天持股、現金或 managed trade 的已實現損益。
                  </p>
                </div>
                {tradeCsvBatches.length > 3 ? (
                  <GhostButton onClick={() => setShowAllTradeCsvBatches((value) => !value)}>
                    {showAllTradeCsvBatches ? "收合" : "查看全部批次"}
                  </GhostButton>
                ) : null}
              </div>

              <div className="mt-4 space-y-2">
                {visibleTradeCsvBatches.map((batch, index) => (
                  <div key={batch.importBatchId} className="rounded-xl border border-black/5 bg-white/60 p-3 dark:border-white/6 dark:bg-white/[.035]">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs font-semibold">
                            {batch.sourceFileNames.length
                              ? batch.sourceFileNames.join("、")
                              : index === 0
                                ? "最近匯入（舊版未保存檔名）"
                                : `較早批次 ${index + 1}（舊版未保存檔名）`}
                          </p>
                          <span className="rounded-full bg-black/[.045] px-2 py-0.5 text-[10px] font-semibold text-black/45 dark:bg-white/[.06] dark:text-white/45">
                            {batch.remainingCount} 筆
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-5 pp-readable-muted">
                          {batch.firstDate} → {batch.lastDate} · 買 {batch.buyCount} / 賣 {batch.sellCount}
                          {" · "}台股 {batch.twCount} / 美股 {batch.usCount}
                        </p>
                        <p className="mt-1 text-[11px] leading-5 pp-readable-muted">
                          {batch.accounts.join("、")}
                          {" · "}fee 約 TWD {batch.feesTwd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          {" · "}tax 約 TWD {batch.taxesTwd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <GhostButton onClick={() => exportHistoricalTradeCsvBatch(batch)}>
                          <Download size={15} />匯出稽核
                        </GhostButton>
                        <GhostButton onClick={() => undoHistoricalTradeCsvImport(batch)}>
                          <RotateCcw size={15} />撤銷此批
                        </GhostButton>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          {pendingTradeCsv ? (
            <div className="mt-5 rounded-2xl border border-[#6c8c79]/25 bg-[#edf2ee] p-4 dark:border-[#6c8c79]/20 dark:bg-[#17201b]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">匯入前預覽 · {pendingTradeCsv.fileName}</p>
                  <p className="mt-1 text-xs leading-5 pp-readable-muted">
                    尚未寫入任何資料。系統已檢查與現有交易的疑似重複成交；確認時將重新驗證。來源檔名會保留供稽核。
                  </p>
                </div>
                <span className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-semibold text-black/55 dark:bg-white/8 dark:text-white/55">
                  {pendingTradeCsv.preview.importedCount} 筆
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
                <div className="rounded-xl bg-white/65 p-3 dark:bg-white/[.045]">
                  <p className="text-[11px] pp-readable-muted">買 / 賣</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">{pendingTradeCsv.preview.buyCount} / {pendingTradeCsv.preview.sellCount}</p>
                </div>
                <div className="rounded-xl bg-white/65 p-3 dark:bg-white/[.045]">
                  <p className="text-[11px] pp-readable-muted">台股 / 美股</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">{pendingTradeCsv.preview.twCount} / {pendingTradeCsv.preview.usCount}</p>
                </div>
                <div className="rounded-xl bg-white/65 p-3 dark:bg-white/[.045]">
                  <p className="text-[11px] pp-readable-muted">日期範圍</p>
                  <p className="mt-1 text-sm font-semibold">{pendingTradeCsv.preview.firstDate} → {pendingTradeCsv.preview.lastDate}</p>
                </div>
                <div className="rounded-xl bg-white/65 p-3 dark:bg-white/[.045]">
                  <p className="text-[11px] pp-readable-muted">帳戶數</p>
                  <p className="mt-1 text-sm font-semibold tabular-nums">{pendingTradeCsv.preview.accounts.length}</p>
                </div>
              </div>

              <div className="mt-3 rounded-xl bg-white/55 p-3 text-xs leading-5 text-black/50 dark:bg-white/[.035] dark:text-white/50">
                <p>帳戶：{pendingTradeCsv.preview.accounts.join("、")}</p>
                <p className="mt-1">
                  明確手續費約 TWD {pendingTradeCsv.preview.feesTwd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                  {" · "}
                  明確交易稅約 TWD {pendingTradeCsv.preview.taxesTwd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
                <p className="mt-1 pp-readable-muted">
                  美股費用僅依各列保存的歷史 USD/TWD 換算供預覽；不會使用今天匯率。
                </p>
              </div>

              <details className="mt-3 rounded-xl border border-current/10 px-3" data-testid="historical-csv-position-preview">
                <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">核對股數 · {pendingTradeCsv.preview.positionRows.length} 個標的／帳戶</summary>
                <p className="pb-2 text-xs pp-readable-muted">檔內買進減賣出股數僅供對照，不是完整歷史或預計庫存；匯入不會修改目前持股、現金及成本。</p>
                <div className="space-y-2 pb-3">{pendingTradeCsv.preview.positionRows.map(row=><div key={JSON.stringify([row.market,row.symbol,row.account])} className="rounded-lg border border-current/10 p-2 text-xs"><strong className="block break-words">{row.market}:{row.symbol} · {row.account}</strong><p>檔內買進 {row.buyQuantity.toLocaleString()} ／ 賣出 {row.sellQuantity.toLocaleString()}</p><p>檔內淨股數 {row.netQuantity.toLocaleString()} ／ 目前庫存 {row.currentQuantity.toLocaleString()}</p></div>)}</div>
              </details>
              <div className="mt-3 space-y-2">
                {pendingTradeCsv.preview.sampleRows.map((row, index) => (
                  <div key={`${row.date}-${row.market}-${row.symbol}-${index}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-black/5 bg-white/55 px-3 py-2 text-xs dark:border-white/6 dark:bg-white/[.035]">
                    <span className="font-semibold">{row.date} · {row.type === "buy" ? "買進" : "賣出"} · {row.market}:{row.symbol}</span>
                    <span className="pp-readable-muted">
                      {row.quantity.toLocaleString()} × {row.price.toLocaleString()} · {row.account}
                    </span>
                  </div>
                ))}
                {pendingTradeCsv.preview.importedCount > pendingTradeCsv.preview.sampleRows.length ? (
                  <p className="px-1 text-[11px] pp-readable-muted">
                    另有 {pendingTradeCsv.preview.importedCount - pendingTradeCsv.preview.sampleRows.length} 筆已通過相同驗證，為避免手機畫面過長未逐列展開。
                  </p>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={confirmHistoricalTradeCsvImport}>
                  <Upload size={16} />確認匯入 {pendingTradeCsv.preview.importedCount} 筆
                </Button>
                <GhostButton onClick={() => setPendingTradeCsv(null)}>取消預覽</GhostButton>
              </div>
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap gap-2">
            <Button onClick={() => tradeCsvRef.current?.click()}>
              <Upload size={16} />{pendingTradeCsv ? "重新選擇 CSV" : "選擇歷史成交 CSV"}
            </Button>
            <GhostButton onClick={() => downloadText("portfoliopilot-historical-trades-template.csv", historicalTradeCsvTemplate(), "text/csv;charset=utf-8")}>
              <FileSpreadsheet size={16} />下載成交範本
            </GhostButton>
            <input
              ref={tradeCsvRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => void prepareHistoricalTradeCsvFile(event.target.files?.[0])}
            />
          </div>
        </CardContent>
      </Card>

        </div>
      </details>

      <details id="settings-fx" data-settings-section="fx" className="pp-section-anchor rounded-xl border border-black/8 p-2 dark:border-white/10" data-ux-role="settings-fx">
        <summary className="flex min-h-11 cursor-pointer items-center px-2 text-sm font-semibold">USD／TWD 匯率設定 · {state.usdTwd.toFixed(2)}</summary>
        <div className="mt-2">
          <Card><CardContent>
          <h3 className="font-semibold">匯率設定</h3>
          <p className="mt-2 text-sm leading-6 pp-readable-muted">美股資產依手動設定的匯率換算。</p>
          <label className="mt-5 block text-xs font-semibold pp-readable-muted">USD / TWD</label>
          <input
            className="field mt-2 max-w-[220px]"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="1"
            value={usdDraft ?? String(state.usdTwd)}
            onChange={(e) => setUsdDraft(e.target.value)}
            onBlur={() => {
              if (usdDraft === null) return;
              const value = Number(usdDraft);
              if (Number.isFinite(value) && value > 0) {
                if (!onChange({ ...state, usdTwd: value })) return;
                toast.success(`USD/TWD 已更新為 ${value.toFixed(2)}`);
                setUsdDraft(null);
              } else {
                toast.error("請輸入大於 0 的有效 USD/TWD 匯率");
                setUsdDraft(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
              if (e.key === "Escape") {
                setUsdDraft(null);
                e.currentTarget.blur();
              }
            }}
          />
          <p className="mt-2 text-xs pp-readable-muted">離開欄位或按 Enter 儲存。</p>
        </CardContent>
      </Card>

        </div>
      </details>

      <details id="settings-danger" data-settings-section="danger" className="rounded-2xl border border-[#b98b57]/25 p-2 dark:border-[#b98b57]/20" data-ux-role="settings-danger">
        <summary className="flex min-h-11 cursor-pointer items-center px-2 text-sm font-semibold">危險操作：清空或重設資料</summary>
        <div className="mt-2">
          <Card><CardContent>
          <h3 className="font-semibold">資料重設</h3>
          <p className="mt-2 text-sm leading-6 pp-readable-muted">清空會刪除本機資料；載入示範資料將覆蓋現有內容。</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <GhostButton onClick={() => {
              if (!window.confirm("確定要清空本機的持股、ETF 成分來源、交易／現金流、筆記與淨值歷史嗎？建議先匯出 JSON。")) return;
              if (!checkpointBeforeReplacement() || !onChange(emptyState)) return;
              toast.success("本機資料已清空");
            }}><Trash2 size={16} />清空資料</GhostButton>
            <GhostButton onClick={() => {
              if (!window.confirm("確定要恢復示範資料嗎？目前本機資料會被覆蓋。")) return;
              if (!checkpointBeforeReplacement() || !onChange(demoState)) return;
              toast.success("已恢復示範資料");
            }}><RotateCcw size={16} />示範資料</GhostButton>
          </div>
        </CardContent>
      </Card>

        </div>
      </details>
    </div>
  );
}
