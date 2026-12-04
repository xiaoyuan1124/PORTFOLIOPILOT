"use client";
import {Component,type ReactNode} from "react";
import {AlertCircle} from "lucide-react";
export function PageLoading(){return <div role="status" data-testid="workspace-loading" className="pp-motion-loading flex items-center gap-2 rounded-xl border border-current/10 p-4 text-sm pp-readable-muted">正在載入此功能…</div>;}
export class PageLoadBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return {failed:true};}
 render(){
  if(!this.state.failed)return this.props.children;
  return <div role="alert" className="pp-status-panel p-4">
   <h2 className="flex items-center gap-2 font-semibold"><AlertCircle size={18}/>此功能暫時無法開啟</h2>
   <p className="mt-2 text-sm pp-readable-muted">首次離線開啟或網站更新時可能尚未取得功能程式。可返回其他頁面，或連線後重新整理。請先保留未儲存的輸入；重新整理不會清除已保存的本機資料。</p>
   <button type="button" className="mt-3 min-h-11 rounded-lg border border-current/20 px-3 text-sm" onClick={()=>window.location.reload()}>重新整理網站</button>
  </div>;
 }
}
