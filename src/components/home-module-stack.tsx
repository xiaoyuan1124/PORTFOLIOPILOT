"use client";
import type {ReactNode} from "react";
import {Fragment,useState} from "react";
import type {HomeModule,HomePreferences} from "@/lib/home-modules";
import {homeModulePresentation,HOME_MODULE_LABELS} from "@/lib/home-modules";
import type {Density} from "@/lib/app-density";
export function HomeModuleStack({prefs,modules,density="standard"}:{prefs:HomePreferences;modules:Record<HomeModule,ReactNode>;density?:Density}){
 const presentation=homeModulePresentation(prefs,density);
 const [expanded,setExpanded]=useState(false);
 const render=(ids:HomeModule[])=>ids.map(id=><Fragment key={id}>{modules[id]}</Fragment>);
 if(!presentation.secondary.length)return <div className="pp-home-module-custom" data-home-presentation={presentation.layout}>{render(presentation.primary)}</div>;
 if(presentation.layout==="custom")return <div className="pp-home-module-custom" data-home-presentation="custom">{render(presentation.primary)}</div>;
 if(presentation.layout==="comfortable")return <div className="pp-home-module-custom" data-home-presentation="comfortable">{render(presentation.primary)}
 <details className="min-w-0 rounded-xl border border-current/15 p-2" onToggle={e=>setExpanded(e.currentTarget.open)}><summary className="flex min-h-11 cursor-pointer items-center px-2 text-sm font-medium">更多首頁資訊 · {presentation.secondary.map(id=>HOME_MODULE_LABELS[id]).join("、")}</summary>{expanded&&<div className="space-y-3 pt-2">{render(presentation.secondary)}</div>}</details>
 </div>;
 return <div className="pp-home-module-stack" data-home-presentation={presentation.layout}><div className="pp-home-lane">{render(presentation.primary)}</div><div className="pp-home-lane">{render(presentation.secondary)}</div></div>;
}
