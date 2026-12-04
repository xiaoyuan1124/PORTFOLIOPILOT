"use client";

import { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Search, X, ArrowRight, History, Pin, PinOff } from "lucide-react";
import {findTasks,TASKS,TASK_SHORTCUT_KEY,DEFAULT_TASK_SHORTCUTS,MAX_TASK_SHORTCUTS,parseTaskShortcuts,toggleTaskShortcut,type TaskTarget,type RecentSecurity} from "@/lib/task-navigation";
import type { AppState } from "@/lib/types";
import type {WorkbenchPage} from "@/lib/app-layout";
import {quickRoutes,type AppSection} from "./navigation-registry";
import {researchQuotes,researchRevenue} from "@/lib/research-data";
import { buildHoldingLookupCatalog, searchHoldingLookupCatalog, type HoldingLookupCandidate } from "@/lib/holding-autofill";
import { accountName } from "@/lib/local-data";
import { Badge } from "./ui";
import {holdingSearchDestination,remainingSecurityResults,securityDestination} from "@/lib/search-destination";

export type {AppSection} from "./navigation-registry";

export function QuickSearch({
  state,
  open,
  onOpenChange,
  onNavigate,
  workbench=false,
  onWorkspace,onTask,recent=[],onClearRecent
}: {
  state: AppState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (section: AppSection, researchKey?: string, researchType?: "stock" | "etf") => void;
  workbench?:boolean;
  onWorkspace?:(page:WorkbenchPage)=>void;
  onTask?:(target:TaskTarget)=>void;recent?:RecentSecurity[];onClearRecent?:()=>void;
}) {
  const [query, setQuery] = useState("");
  const [shortcuts,setShortcuts]=useState<string[]>(()=>{try{return parseTaskShortcuts(JSON.parse(localStorage.getItem(TASK_SHORTCUT_KEY)??"null"));}catch{return [...DEFAULT_TASK_SHORTCUTS];}});
  const [editingShortcuts,setEditingShortcuts]=useState(false);
  const [shortcutFeedback,setShortcutFeedback]=useState("");
  function updateShortcuts(next:string[]){setShortcuts(next);try{localStorage.setItem(TASK_SHORTCUT_KEY,JSON.stringify(next));setShortcutFeedback("");}catch{setShortcutFeedback("已套用，但無法保存捷徑設定。");}}
  function toggleShortcut(id:string){if(!shortcuts.includes(id)&&shortcuts.length>=MAX_TASK_SHORTCUTS){setShortcutFeedback("最多四個常用捷徑，請先取消一個。");return;}updateShortcuts(toggleTaskShortcut(shortcuts,id));}
  const [catalog, setCatalog] = useState<HoldingLookupCandidate[] | null>(null);
  const [loadError, setLoadError] = useState("");

  const searching = open && Boolean(query.trim());
  useEffect(() => {
    if (!searching || catalog !== null) return;
    let active = true;
    const timer = window.setTimeout(() => { void Promise.all([researchQuotes(), researchRevenue()])
      .then(([quotes, revenue]) => {
        if (active) {
          setCatalog(buildHoldingLookupCatalog(quotes, revenue));
          setLoadError("");
        }
      })
      .catch(() => {
        if (active) {
          setCatalog([]);
          setLoadError("官方台股／ETF 清單載入失敗，可能是網路或資料快取暫時無法取得。");
        }
      }); }, 150);
    return () => { active = false; window.clearTimeout(timer); };
  }, [catalog, searching]);

  const loading = searching && catalog === null;
  const taskResults=useMemo(()=>onTask?findTasks(query):[],[query,onTask]);

  const securityResults = useMemo(
    () => query.trim() ? searchHoldingLookupCatalog(catalog ?? [], query, 10) : [],
    [catalog, query]
  );

  const holdingResults = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return state.holdings
      .filter((holding) => `${holding.symbol} ${holding.name} ${holding.sector} ${accountName(holding.account)}`.toLowerCase().includes(needle))
      .slice(0, 6);
  }, [query, state.holdings]);

  const visibleSecurityResults = useMemo(
    () => remainingSecurityResults(holdingResults,catalog??[],securityResults),
    [holdingResults,catalog,securityResults]
  );

  function setOpen(next: boolean) {
    if (!next){setQuery("");setEditingShortcuts(false);setShortcutFeedback("");}
    onOpenChange(next);
  }

  function go(section: AppSection, researchKey?: string, researchType?: "stock" | "etf") {
    setQuery("");setEditingShortcuts(false);
    onOpenChange(false);
    onNavigate(section, researchKey, researchType);
  }

  function retryCatalog() {
    setLoadError("");
    setCatalog(null);
  }


  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="pp-motion-overlay fixed inset-0 z-50 bg-black/35 backdrop-blur-sm" />
        <Dialog.Content className="pp-motion-search fixed left-1/2 top-[10vh] z-50 w-[calc(100%-1.5rem)] max-w-[680px] -translate-x-1/2 overflow-hidden rounded-[26px] border border-black/10 bg-[#f8f7f3] shadow-2xl outline-none dark:border-white/10 dark:bg-[#111614]">
          <Dialog.Title className="sr-only">快速搜尋與前往</Dialog.Title>
          <Dialog.Description className="sr-only">搜尋持股、官方個股或 ETF，也可快速前往主要功能。</Dialog.Description>
          <div className="flex items-center gap-3 border-b border-black/6 px-4 dark:border-white/8">
            <Search size={19} className="shrink-0 pp-readable-muted" />
            <input
              autoFocus
              aria-label="搜尋股票與功能"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜尋股票代號、公司、產業、帳戶，或快速前往…"
              className="h-14 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-black/30 dark:placeholder:text-white/30"
            />
            <Dialog.Close className="grid h-11 w-11 place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/8" aria-label="關閉">
              <X size={18} />
            </Dialog.Close>
          </div>

          <div className="max-h-[68vh] overflow-y-auto p-3">
            {!query.trim()&&onTask&&<section aria-label="常用功能" className="mb-3 border-b border-current/10 pb-2">
              <div className="flex items-center justify-between px-2"><p className="text-xs font-semibold">常用功能</p><button type="button" className="min-h-11 text-xs underline" aria-expanded={editingShortcuts} onClick={()=>setEditingShortcuts(v=>!v)}>{editingShortcuts?"完成設定":"編輯捷徑"}</button></div>
              {editingShortcuts?<><p className="px-2 text-xs opacity-90">選擇最多四個常用功能 · {shortcuts.length}/{MAX_TASK_SHORTCUTS}</p><div className="divide-y divide-current/10">{TASKS.map(task=><label key={task.id} className="flex min-h-11 items-center gap-2 px-2 text-sm"><input type="checkbox" checked={shortcuts.includes(task.id)} disabled={!shortcuts.includes(task.id)&&shortcuts.length>=MAX_TASK_SHORTCUTS} onChange={()=>toggleShortcut(task.id)}/>{task.label}</label>)}</div><button type="button" className="min-h-11 px-2 text-xs underline" onClick={()=>updateShortcuts([...DEFAULT_TASK_SHORTCUTS])}>恢復預設捷徑</button></>:<div className="grid grid-cols-2 gap-2">{shortcuts.map(id=>{const task=TASKS.find(t=>t.id===id);return task?<button type="button" key={id} data-action-id={id} onClick={()=>{setOpen(false);onTask(task.target);}} className="flex min-h-11 items-center gap-2 rounded-lg border border-current/15 px-2 py-2 text-left text-xs font-medium"><Pin size={14} className="shrink-0"/><span>{task.label}</span></button>:null;})}{!shortcuts.length&&<p className="col-span-2 px-2 text-xs opacity-90">尚無捷徑，可使用編輯捷徑新增。</p>}</div>}
              {shortcutFeedback&&<p role="status" className="px-2 text-xs">{shortcutFeedback}</p>}
            </section>}
            {!query.trim()&&recent.length>0&&<section className="mb-3 border-b border-current/10 pb-2" aria-label="最近瀏覽"><div className="flex items-center justify-between px-2"><p className="text-xs font-semibold">最近瀏覽</p><button type="button" className="min-h-11 text-xs underline" onClick={onClearRecent}>清除紀錄</button></div>{recent.map(item=>{const row=catalog?.find(r=>r.venue+":"+r.code===item.key);return <button key={item.key} type="button" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-current/5" onClick={()=>go("research",item.key,item.type)}><History size={16}/><strong>{item.key.split(":")[1]} {row?.name??""}</strong><span className="ml-auto text-xs opacity-90">{item.key.split(":")[0]}</span></button>;})}</section>}
            {!!taskResults.length&&<section className="mb-3" aria-label="功能搜尋結果"><p className="px-2 pb-1 text-xs font-semibold">功能</p>{taskResults.map(task=><div key={task.id} className="flex items-center gap-1"><button type="button" data-action-id={task.id} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 text-left hover:bg-current/5" onClick={()=>{setOpen(false);onTask?.(task.target);}}><span className="min-w-0 flex-1"><strong className="block text-sm">{task.label}</strong><span className="block text-xs opacity-90">{task.detail}</span></span><ArrowRight size={16}/></button><button type="button" aria-label={(shortcuts.includes(task.id)?"取消捷徑 ":"加入捷徑 ")+task.label} aria-pressed={shortcuts.includes(task.id)} className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-current/15" onClick={()=>toggleShortcut(task.id)}>{shortcuts.includes(task.id)?<PinOff size={16}/>:<Pin size={16}/>}</button></div>)}{shortcutFeedback&&<p role="status" className="px-2 text-xs">{shortcutFeedback}</p>}</section>}
            {!query.trim() ? (
              <div>
                <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-[.14em] pp-readable-muted">快速前往</p>
                <div className="grid gap-1 sm:grid-cols-2">
                  {quickRoutes(workbench&&!!onWorkspace).filter(item=>!onTask||editingShortcuts||!shortcuts.includes(item.id)).map(item=>{
                    const Icon=item.icon;
                    return <button key={item.id} data-action-id={item.id} onClick={()=>{if(item.kind==="workspace"){setOpen(false);onWorkspace?.(item.key);}else go(item.key);}} className="flex min-h-14 items-center gap-3 rounded-xl px-3 text-left transition hover:bg-black/[.04] dark:hover:bg-white/[.05]"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-black/[.04] dark:bg-white/[.06]"><Icon size={18}/></span><span className="min-w-0"><strong className="block text-sm">{item.heading}</strong><span className="text-xs opacity-75">{item.detail}</span></span></button>;
                  })}
                </div>
                <p className="mt-3 px-2 text-xs leading-5 pp-readable-muted">快捷鍵：⌘K / Ctrl+K。輸入台股或 ETF 代號可直接打開官方研究頁。</p>
                {loadError ? (
                  <div className="mx-2 mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#b98b57]/20 bg-[#f5ece1] px-3 py-2 text-xs text-[#6f4c26] dark:border-[#b98b57]/20 dark:bg-[#2a2117] dark:text-[#e0bd8c]">
                    <span>{loadError}</span>
                    <button type="button" onClick={retryCatalog} className="min-h-11 min-w-11 shrink-0 font-semibold underline underline-offset-2">重試</button>
                  </div>
                ) : null}
              </div>
            ) : null}

            {holdingResults.length ? (
              <div className="mb-3">
                <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[.14em] pp-readable-muted">我的持股</p>
                {holdingResults.map((holding) => <button key={holding.id} onClick={() => {
                  const target=holdingSearchDestination(holding,catalog??[]);
                  if(target)return go("research",target.key,target.type);
                  go("portfolio");
                }} className="flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-black/[.04] dark:hover:bg-white/[.05]"><span className="min-w-0"><strong className="block truncate text-sm">{holding.symbol} · {holding.name}</strong><span className="mt-0.5 block truncate text-xs pp-readable-muted">{holding.sector} · {accountName(holding.account)}</span></span><Badge>持有</Badge></button>)}
              </div>
            ) : null}

            {visibleSecurityResults.length ? (
              <div>
                <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-[.14em] pp-readable-muted">官方台股／ETF 研究</p>
                {visibleSecurityResults.map((row) => <button key={`${row.venue}:${row.code}`} onClick={() => {const target=securityDestination(row);go("research",target.key,target.type);}} className="flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-black/[.04] dark:hover:bg-white/[.05]"><span className="min-w-0"><strong className="block truncate text-sm">{row.code} · {row.name}</strong><span className="mt-0.5 block truncate text-xs pp-readable-muted">{row.industry} · {row.type === "etf" ? "ETF" : "個股"} · 收盤 {row.close.toLocaleString()}</span></span><span className="shrink-0 text-right text-xs pp-readable-muted">{row.venue}<span className="mt-0.5 block text-[10px]">{row.date}</span></span></button>)}
              </div>
            ) : null}

            {query.trim() && loadError ? (
              <div className="px-3 py-8 text-center">
                <p className="text-sm font-semibold text-[#7d5729] dark:text-[#e5bd86]">官方搜尋資料目前無法載入</p>
                <p className="mx-auto mt-2 max-w-md text-xs leading-5 pp-readable-muted">{loadError}</p>
                <button type="button" onClick={retryCatalog} className="mt-4 min-h-11 rounded-xl border border-black/8 px-4 text-sm font-semibold dark:border-white/10">重新載入</button>
              </div>
            ) : null}
            {query.trim() && !loadError && !holdingResults.length && !visibleSecurityResults.length && !taskResults.length && !loading ? <p className="px-3 py-10 text-center text-sm pp-readable-muted">找不到符合的功能、持股、個股或 ETF 官方資料。</p> : null}
            {query.trim() && loading ? <p className="px-3 py-10 text-center text-sm pp-readable-muted">正在載入官方台股／ETF 清單…</p> : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
