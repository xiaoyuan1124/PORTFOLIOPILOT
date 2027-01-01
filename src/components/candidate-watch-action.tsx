"use client";
import { Star } from "lucide-react";
import {toast} from "sonner";
import {localDateKey} from "@/lib/calc";
import {addToWatchlist,watchlistContains,type WatchlistCandidate} from "@/lib/watchlist";
import type {AppState} from "@/lib/types";

/** A candidate saved from any research surface is the same local watchlist item. */
export function CandidateWatchAction({state,candidate,onChange}:{state:AppState;candidate:WatchlistCandidate;onChange?:(state:AppState)=>boolean}){
  if(!onChange)return null;
  const watchlist=state.watchlist??[];
  const watched=watchlistContains(watchlist,{venue:candidate.venue,symbol:candidate.code});
  function save(){
    if(!onChange||watched)return;
    const next=addToWatchlist(watchlist,candidate,localDateKey());
    if(next!==watchlist&&onChange({...state,watchlist:next}))toast.success("已加入自選清單");
  }
  const venue=candidate.venue==="TWSE"?"上市":"上櫃";
  return <button type="button" disabled={watched} aria-label={`${watched?"已在自選":"加入自選"} ${candidate.code} ${venue}`} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-lg border border-current/15 px-3 text-xs font-medium disabled:opacity-60" onClick={save}><Star size={15} aria-hidden="true"/>{watched?"已在自選":"加入自選"}</button>;
}
