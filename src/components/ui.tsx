"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ChevronDown, X, Inbox } from "lucide-react";
import {createContext,useCallback,useContext,useEffect,useRef,type ButtonHTMLAttributes,type HTMLAttributes,type ReactNode} from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("pp-card rounded-xl border border-black/6 bg-white/88 shadow-[0_14px_40px_rgba(31,51,42,0.06)] backdrop-blur dark:border-white/8 dark:bg-[#151a18]/92", className)} {...props} />;
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("pp-density-header px-3 pt-3 sm:px-4 sm:pt-4", className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("pp-density-content p-3 sm:p-4", className)} {...props} />;
}

export function Button({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={cn("pp-primary-button inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition active:scale-[.98] disabled:pointer-events-none disabled:opacity-40 bg-[#1f332a] text-white hover:bg-[#2a4438] dark:bg-[#dce9e2] dark:text-[#122018] dark:hover:bg-white", className)} {...props} />;
}

export function GhostButton({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={cn("pp-ghost-button inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-black/7 bg-white px-4 text-sm font-semibold text-[#26332d] transition hover:bg-[#f3f5f2] active:scale-[.98] dark:border-white/9 dark:bg-white/4 dark:text-[#e8eee9] dark:hover:bg-white/8", className)} {...props} />;
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "good" | "warn" }) {
  const toneClass = tone === "good" ? "bg-[#e6f1e9] text-[#27563b] dark:bg-[#173426] dark:text-[#a8dab8]" : tone === "warn" ? "bg-[#f5ece1] text-[#7d5729] dark:bg-[#382817] dark:text-[#e5bd86]" : "bg-black/5 text-black/60 dark:bg-white/8 dark:text-white/60";
  return <span className={cn("pp-badge", `pp-badge-${tone}`, "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold", toneClass)}>{children}</span>;
}

export function EmptyState({title,description,action,compact=false}:{title:string;description:string;action?:ReactNode;compact?:boolean}){
 return <div className={"pp-empty-state flex rounded-xl border border-dashed border-current/15 "+(compact?"items-center gap-2 p-2 text-left":"flex-col items-center justify-center gap-2 px-4 py-7 text-center")} data-testid="empty-state"><Inbox size={compact?20:26} strokeWidth={1.5} className="pp-readable-muted" aria-hidden="true"/><div className="min-w-0"><p className="text-sm font-semibold">{title}</p><p className="max-w-sm text-xs leading-5 pp-readable-muted">{description}</p></div>{action}</div>;
}

export function Metric({ label, value, helper }: { label: string; value: string; helper?: string }) {
  const numberRef=useRef<HTMLParagraphElement>(null),previous=useRef(value);
  useEffect(()=>{const el=numberRef.current;if(previous.current===value||!el)return;previous.current=value;el.removeAttribute("data-value-changed");const frame=requestAnimationFrame(()=>el.setAttribute("data-value-changed","true"));return()=>{cancelAnimationFrame(frame);el.removeAttribute("data-value-changed");};},[value]);
  return <div className="pp-financial-metric min-w-0"><p className="pp-metric-label font-medium pp-readable-muted">{label}</p><p ref={numberRef} onAnimationEnd={()=>numberRef.current?.removeAttribute("data-value-changed")} className="pp-motion-value pp-metric-number mt-1 font-semibold tabular-nums tracking-tight">{value}</p>{helper ? <p className="pp-metric-helper mt-1 pp-readable-muted">{helper}</p> : null}</div>;
}


export function InfoDisclosure({
  summary,
  children,
  className
}: {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details className={cn("pp-disclosure group rounded-xl border border-black/6 bg-black/[.018] dark:border-white/7 dark:bg-white/[.025]", className)}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3 text-xs font-semibold pp-readable-muted marker:hidden">
        <span>{summary}</span>
        <ChevronDown size={15} className="shrink-0 transition group-open:rotate-180" />
      </summary>
      <div className="border-t border-black/5 px-3 py-3 text-xs leading-5 pp-readable-muted dark:border-white/6">
        {children}
      </div>
    </details>
  );
}

// Each controlled modal has its own optional draft guard. Successful saves close directly.
const ModalDraftContext=createContext<((guard:(()=>boolean)|null)=>void)|null>(null);
export function useModalDraftGuard(dirty:boolean){
 const register=useContext(ModalDraftContext);
 useEffect(()=>{if(!register||!dirty)return;register(()=>window.confirm("尚有未儲存的交易內容，確定捨棄並關閉？"));return()=>register(null);},[register,dirty]);
}

export function Modal({
  trigger,
  title,
  children,
  open,
  onOpenChange
}: {
  trigger: ReactNode;
  title: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const closeGuard=useRef<(()=>boolean)|null>(null);
  const registerGuard=useCallback((guard:(()=>boolean)|null)=>{closeGuard.current=guard;},[]);
  function changeOpen(next:boolean){if(!next&&open!==undefined&&closeGuard.current&&!closeGuard.current())return;onOpenChange?.(next);}
  return (
    <Dialog.Root open={open} onOpenChange={changeOpen}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="pp-motion-overlay fixed inset-0 z-50 bg-black/40" />
        <Dialog.Content className="app-modal-sheet pp-modal fixed bottom-0 left-0 right-0 z-50 max-h-[calc(100dvh-.75rem)] overflow-y-auto overscroll-contain rounded-t-[28px] border border-black/10 bg-[#f8f7f3] p-0 shadow-2xl outline-none dark:border-white/10 dark:bg-[#111614] md:bottom-auto md:left-1/2 md:right-auto md:top-1/2 md:max-h-[88dvh] md:w-[min(560px,calc(100vw-2rem))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[28px]">
          <div className="pp-modal-header sticky top-0 z-10 flex items-center justify-between border-b border-black/5 bg-[#f8f7f3]/96 px-5 py-4 backdrop-blur dark:border-white/6 dark:bg-[#111614]/96 md:px-6">
            <Dialog.Title className="min-w-0 break-words pr-3 text-xl font-semibold">{title}</Dialog.Title>
            <Dialog.Description className="sr-only">{title}操作視窗</Dialog.Description>
            <Dialog.Close asChild>
              <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/8" aria-label="關閉"><X size={20} /></button>
            </Dialog.Close>
          </div>
          <div className="pp-modal-body px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 md:px-6 md:pb-6">
            <ModalDraftContext.Provider value={registerGuard}>{children}</ModalDraftContext.Provider>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
