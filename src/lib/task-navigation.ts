import type {PortfolioTab} from "../components/portfolio";
import type {ResearchTab} from "../components/research";
export type HoldingView={query:string;sort:"value"|"gain"|"return"|"name";account:string;display?:"compact"|"detail"|"allocation"};
export const DEFAULT_HOLDING_VIEW:HoldingView={query:"",sort:"value",account:"all"};
export type TaskTarget={kind:"portfolio";tab:PortfolioTab;newRecord?:true}|{kind:"research";tab:ResearchTab}|{kind:"settings"};
type Task={id:string;label:string;detail:string;aliases:string;target:TaskTarget};
export const TASKS:readonly Task[]=[
 {id:"holdings",label:"查看持股成本",detail:"持股、均價、現價及損益",aliases:"資產 庫存 成本 均價 現價 持股 損益",target:{kind:"portfolio",tab:"holdings"}},
 {id:"portfolio.performance",label:"資產績效",detail:"資產走勢與報酬",aliases:"績效 淨值 報酬 獲利 今日損益",target:{kind:"portfolio",tab:"performance"}},
 {id:"portfolio.lookthrough",label:"ETF 穿透與重複持股",detail:"ETF 成分與重疊曝險",aliases:"etf ETF重複持股 重複持股 成分 穿透 重疊",target:{kind:"portfolio",tab:"lookthrough"}},
 {id:"portfolio.risk",label:"風險曝險",detail:"集中度、產業、配置風險",aliases:"風險 曝險 集中度 分散",target:{kind:"portfolio",tab:"risk"}},
 {id:"portfolio.targets",label:"配置目標",detail:"投資配置與目標比例",aliases:"配置 比例 再平衡 定期定額 模擬 倉位 試算 調倉",target:{kind:"portfolio",tab:"targets"}},
 {id:"portfolio.report",label:"投資報告",detail:"績效報告、CSV 與列印",aliases:"報告 csv markdown pdf 匯出績效",target:{kind:"portfolio",tab:"report"}},
 {id:"records.new",label:"新增交易紀錄",detail:"直接開啟新增交易／現金流表單",aliases:"新增紀錄 新增交易 記帳 買入 買進 賣出 入金 出金 交易 現金流",target:{kind:"portfolio",tab:"activity",newRecord:true}},
 {id:"records",label:"交易／現金流",detail:"查看歷史紀錄",aliases:"交易 紀錄 現金流 買賣 歷史",target:{kind:"portfolio",tab:"activity"}},
 {id:"records.dividends",label:"股息紀錄",detail:"股息及配息管理",aliases:"股息 配息 股利 收益",target:{kind:"portfolio",tab:"dividends"}},
 {id:"records.journal",label:"投資筆記",detail:"投資想法與檢討",aliases:"筆記 日誌 紀錄 心得",target:{kind:"research",tab:"journal"}},
 {id:"research.snapshot",label:"個股研究",detail:"公司行情與基本面",aliases:"個股 股票 研究 財務 籌碼",target:{kind:"research",tab:"snapshot"}},
 {id:"research.etf",label:"ETF 深度研究",detail:"基金成分與資料",aliases:"etf 基金 成分",target:{kind:"research",tab:"etf"}},
 {id:"research.sector",label:"產業強弱",detail:"產業排行、熱力圖及輪動",aliases:"產業 族群 熱力圖 輪動 法人",target:{kind:"research",tab:"sectorPulse"}},
 {id:"research.scanner",label:"選股 Scanner",detail:"股票條件檢查",aliases:"選股 scanner 買進條件 篩選",target:{kind:"research",tab:"scanner"}},
 {id:"research.events",label:"持股重大訊息",detail:"公司公告與重要事件",aliases:"事件 重訊 公告 重大訊息",target:{kind:"research",tab:"materialEvents"}},
 {id:"research.revenue",label:"公司營收",detail:"官方月營收",aliases:"營收 yoy mom 基本面",target:{kind:"research",tab:"revenue"}},
 {id:"research.valuation",label:"市場估值",detail:"本益比等官方資料",aliases:"估值 本益比 pe pb",target:{kind:"research",tab:"valuation"}},
 {id:"watch",label:"自選清單",detail:"追蹤股票及 ETF",aliases:"自選 追蹤 觀察 清單",target:{kind:"research",tab:"watchlist"}},
 {id:"settings",label:"設定與資料",detail:"備份、匯入、資料來源、外觀",aliases:"設定 備份 匯入 匯出 json 資料來源 主題 外觀",target:{kind:"settings"}}
];
const norm=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/\s+/g,"").trim();
export function findTasks(query:string){
 const q=norm(query);if(!q)return [];const words=query.normalize("NFKC").trim().split(/\s+/).map(norm).filter(Boolean);
 return TASKS.map((t,i)=>{const label=norm(t.label),aliases=t.aliases.split(" ").map(norm),all=norm(t.label+t.detail+t.aliases);const score=label===q?4:aliases.includes(q)?3:label.includes(q)?2:all.includes(q)||words.length>1&&words.every(word=>all.includes(word))?1:0;return {t,i,score};}).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.i-b.i).slice(0,6).map(x=>x.t);
}
export type RecentSecurity={key:string;type:"stock"|"etf"};
export const RECENT_KEY="portfoliopilot:recent-securities:v1";
export function parseRecent(value:unknown):RecentSecurity[]{
 if(!Array.isArray(value))return [];
 const result:RecentSecurity[]=[];for(const item of value){
  if(!item||typeof item!=="object"||typeof item.key!=="string"||!(/^(TWSE|TPEx):[A-Z0-9]{1,12}$/.test(item.key))||(item.type!=="stock"&&item.type!=="etf")||result.some(x=>x.key===item.key))continue;
  result.push({key:item.key,type:item.type});if(result.length===6)break;
 }return result;
}
export function rememberSecurity(previous:RecentSecurity[],key:string,type:"stock"|"etf"){return parseRecent([{key,type},...previous]);}

export const TASK_SHORTCUT_KEY="portfoliopilot:task-shortcuts:v1";
export const DEFAULT_TASK_SHORTCUTS=["records.new","portfolio.lookthrough","research.scanner"];
export const MAX_TASK_SHORTCUTS=4;
export function parseTaskShortcuts(raw:unknown):string[]{
 if(!Array.isArray(raw))return [...DEFAULT_TASK_SHORTCUTS];
 return [...new Set(raw.filter((id):id is string=>typeof id==="string"&&TASKS.some(t=>t.id===id)))].slice(0,MAX_TASK_SHORTCUTS);
}
export function toggleTaskShortcut(current:string[],id:string):string[]{
 const safe=parseTaskShortcuts(current);
 if(safe.includes(id))return safe.filter(x=>x!==id);
 if(safe.length>=MAX_TASK_SHORTCUTS||!TASKS.some(t=>t.id===id))return safe;
 return [...safe,id];
}
