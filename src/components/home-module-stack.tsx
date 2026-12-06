"use client";
import {Fragment,type ReactNode} from "react";
import type {HomeModule,HomePreferences} from "@/lib/home-modules";
import {homeModulePresentation} from "@/lib/home-modules";
import type {Density} from "@/lib/app-density";
export function HomeModuleStack({prefs,modules,density="standard"}:{prefs:HomePreferences;modules:Record<HomeModule,ReactNode>;density?:Density}){
 const presentation=homeModulePresentation(prefs,density);
 const render=(ids:HomeModule[])=>ids.map(id=><Fragment key={id}>{modules[id]}</Fragment>);
 return <div className="pp-home-module-custom" data-home-presentation={presentation.layout}>{render(presentation.primary)}{presentation.secondary.length>0&&<div className="pp-home-secondary-lane" data-testid="home-secondary-lane">{render(presentation.secondary)}</div>}</div>;
}
