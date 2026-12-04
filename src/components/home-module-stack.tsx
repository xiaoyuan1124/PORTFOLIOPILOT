import type {ReactNode} from "react";
import {Fragment} from "react";
import type {HomeModule,HomePreferences} from "@/lib/home-modules";
import {defaultHomeLayout} from "@/lib/home-modules";
export function HomeModuleStack({prefs,modules}:{prefs:HomePreferences;modules:Record<HomeModule,ReactNode>}){
 const visible=prefs.order.filter(id=>!prefs.hidden.includes(id));
 const render=(ids:HomeModule[])=>ids.map(id=><Fragment key={id}>{modules[id]}</Fragment>);
 // Preserve explicit user order; the core summary stays responsive even in custom mode.
 if(!defaultHomeLayout(prefs))return <div className="pp-home-module-custom">{render(visible)}</div>;
 return <div className="pp-home-module-stack"><div className="pp-home-lane">{render(["drivers"])}</div><div className="pp-home-lane">{render(["priority","allocation","market"])}</div></div>;
}
