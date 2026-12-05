import type {ReactNode} from "react";
import {Fragment} from "react";
import type {HomeModule,HomePreferences} from "@/lib/home-modules";
import {defaultHomeLayout} from "@/lib/home-modules";
export function HomeModuleStack({prefs,modules,focused=false,selected}:{prefs:HomePreferences;modules:Record<HomeModule,ReactNode>;focused?:boolean;selected?:HomeModule}){
 const visible=prefs.order.filter(id=>!prefs.hidden.includes(id)&&(!focused||id!=="drivers"));
 const render=(ids:HomeModule[])=>ids.map(id=><Fragment key={id}>{modules[id]}</Fragment>);
 // Preserve explicit user order; the core summary stays responsive even in custom mode.
 if(focused)return <div className="pp-today-secondary" data-testid="today-secondary">{render(selected?visible.filter(id=>id===selected):visible)}</div>;
 if(!defaultHomeLayout(prefs))return <div className="pp-home-module-custom">{render(visible)}</div>;
 return <div className="pp-home-module-stack"><div className="pp-home-lane">{render(["drivers"])}</div><div className="pp-home-lane">{render(["priority","allocation","market"])}</div></div>;
}
