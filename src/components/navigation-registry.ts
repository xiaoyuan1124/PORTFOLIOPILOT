import {BriefcaseBusiness,FlaskConical,Home,Search,Settings,LayoutDashboard,Wallet,Compass,Star,ReceiptText} from "lucide-react";
import type {WorkbenchPage} from "@/lib/app-layout";
export type AppSection="home"|"portfolio"|"research"|"lab"|"settings";
export const classicNav=[
 {key:"home",id:"home",label:"首頁",heading:"投資總覽",detail:"淨值、資金水位、配置",icon:Home},
 {key:"portfolio",id:"holdings",label:"投資組合",heading:"投資組合",detail:"持股、帳戶、績效",icon:BriefcaseBusiness},
 {key:"research",id:"explore",label:"研究",heading:"研究中心",detail:"股票、ETF、官方選股",icon:Search},
 {key:"lab",id:"lab",label:"策略",heading:"策略實驗室",detail:"指標、價位與策略參數",icon:FlaskConical},
 {key:"settings",id:"settings",label:"我的",heading:"設定與資料",detail:"備份、匯入、匯率",icon:Settings}
] as const;
export const workspaceNav=[
 {key:"today",id:"home",label:"今日",heading:"今日",detail:"淨值、持股影響、市場",icon:LayoutDashboard},
 {key:"assets",id:"holdings",label:"資產",heading:"我的資產",detail:"持股、績效、配置與風險",icon:Wallet},
 {key:"explore",id:"explore",label:"探索",heading:"探索市場",detail:"股票、ETF、產業與選股",icon:Compass},
 {key:"strategy",id:"lab",label:"策略",heading:"策略實驗室",detail:"個人規則、配置與回測",icon:FlaskConical},
 {key:"records",id:"records",label:"紀錄",heading:"交易紀錄",detail:"交易、現金流、股息、筆記",icon:ReceiptText}
] as const;
export const workspaceTitles={...Object.fromEntries(workspaceNav.map(r=>[r.key,r.heading])),watch:"自選"} as Record<WorkbenchPage,string>;
export function quickRoutes(workbench:boolean){
 return workbench?[...workspaceNav.map(r=>({...r,kind:"workspace" as const})),{key:"watch" as const,id:"watch",label:"自選",heading:"自選",detail:"追蹤股票與ETF",icon:Star,kind:"workspace" as const},...classicNav.filter(r=>r.key==="settings").map(r=>({...r,kind:"section" as const}))]:classicNav.map(r=>({...r,kind:"section" as const}));
}
