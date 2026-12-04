"use client";
import {useState} from "react";
import type {AppState,Holding} from "@/lib/types";
import type {HoldingLookupCandidate} from "@/lib/holding-autofill";
import {QuickTradeForm} from "./quick-trade-form";
import {Modal} from "./ui";
export function SecurityTradeActions({state,onChange,candidate,holding}:{state:AppState;onChange:(state:AppState)=>boolean;candidate?:HoldingLookupCandidate;holding?:Holding}){
 const [open,setOpen]=useState<"buy"|"sell"|null>(null);
 const matches=holding?[holding]:candidate?state.holdings.filter(h=>h.type!=="cash"&&h.market==="TW"&&h.symbol.trim().toUpperCase()===candidate.code.trim().toUpperCase()&&h.priceSource===candidate.venue):[];
 const held=matches.length===1?matches[0]:undefined;
 if(!holding&&!candidate)return null;
 return <div className="pp-security-actions" data-testid="security-trade-actions">{(["buy","sell"] as const).map(type=><Modal key={type} title={(type==="buy"?"買進記帳":"賣出記帳")+" · "+(holding?.name??candidate?.name??"")} open={open===type} onOpenChange={v=>setOpen(v?type:null)} trigger={<button type="button" disabled={type==="sell"&&!matches.length} className={"min-h-11 rounded-lg px-2 text-sm font-semibold text-white disabled:opacity-40 "+(type==="buy"?"bg-[#a63d40]":"bg-[#28734e]")}>{type==="buy"?"買進記帳":"賣出記帳"}</button>}><QuickTradeForm state={state} type={type} initialHoldingId={held?.id} initialCandidate={candidate} onChange={onChange} onDone={()=>setOpen(null)}/></Modal>)}</div>;
}
