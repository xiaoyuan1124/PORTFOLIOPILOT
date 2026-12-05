"use client";
import {useSyncExternalStore} from "react";
import {WifiOff} from "lucide-react";
function subscribe(callback:()=>void){window.addEventListener("online",callback);window.addEventListener("offline",callback);return()=>{window.removeEventListener("online",callback);window.removeEventListener("offline",callback);};}
function snapshot(){return navigator.onLine;}
function serverSnapshot(){return true;}
export function ConnectionStatus(){
 const online=useSyncExternalStore(subscribe,snapshot,serverSnapshot);
 if(online)return null;
 return <div data-testid="offline-notice" role="status" className="pp-status-panel flex items-start gap-2 px-3 py-2 text-xs"><WifiOff size={16} className="mt-0.5 shrink-0"/><div><strong>目前離線</strong><p className="mt-0.5">已保存的本機資料仍可使用；行情與成分可能不是最新。請勿將快取視為即時價格。</p></div></div>;
}
