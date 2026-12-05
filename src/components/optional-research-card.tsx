"use client";
import {useState,type ReactNode} from "react";
export function OptionalResearchCard({label,children}:{label:string;children:ReactNode}){
 const [expanded,setExpanded]=useState(false);
 return <details className="min-w-0 rounded-lg border border-current/15 px-3" data-testid="optional-research-card" onToggle={event=>setExpanded(event.currentTarget.open)}><summary className="min-h-11 cursor-pointer flex items-center justify-between gap-2 text-sm font-medium"><span>{label}</span><span className="text-xs pp-readable-muted">{expanded?"收合":"展開"}</span></summary>{expanded&&<div className="pb-3">{children}</div>}</details>;
}
