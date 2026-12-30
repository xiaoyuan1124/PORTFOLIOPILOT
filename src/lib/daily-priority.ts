import type {AppState,EtfComposition} from "./types";
import {assessPersonalPortfolio} from "./personal-strategy";
import {portfolioDataIntegrity} from "./data-integrity";
import {buildPortfolioRiskNotices,type PortfolioRiskResult} from "./portfolio-risk";
import {officialPriceCoverage,localDateKey} from "./calc";
import {cacheMarketFreshness,shouldRejectStaleClosingCache,type TwQuoteCache} from "./market-data";
export type PriorityTask={id:string;title:string;detail:string;target:"holdings"|"risk"|"integrity"|"lab";count:number};
export function dailyPriorityTasks(state:AppState,risk:PortfolioRiskResult,quotes:TwQuoteCache|null,now=new Date(),compositions:EtfComposition[]=state.etfCompositions):PriorityTask[]{
 const tasks:PriorityTask[]=[];
 const integrity=portfolioDataIntegrity(state,localDateKey(now));
 const accountIssues=integrity.items.filter(i=>i.severity==="warning"&&!["tw_price_provenance","tw_future_price_date"].includes(i.id));
 if(accountIssues.length)tasks.push({id:"integrity",title:"帳務與資料待核對",detail:accountIssues[0]!.title,target:"integrity",count:accountIssues.length});
 const coverage=officialPriceCoverage(state.holdings);
 const future=integrity.items.find(i=>i.id==="tw_future_price_date");
 if(coverage.manualOrUnknown>0||(coverage.covered>0&&!coverage.aligned)||future)tasks.push({id:"quotes",title:"官方台股報價待核對",detail:`${coverage.covered}/${coverage.total} 檔具官方來源；請核對交易日`,target:"holdings",count:1});
 const notices=risk.investedValueTwd>0?buildPortfolioRiskNotices(risk):[];
 if(notices.length)tasks.push({id:"risk",title:"投資曝險待檢查",detail:notices[0]!.title,target:"risk",count:notices.length});
 if(state.personalStrategy){
  const a=assessPersonalPortfolio(state,state.personalStrategy,compositions);
  if(a.total>0&&!a.missingPrice&&(a.direction==="reduce"||a.direction==="core"))tasks.push({id:"personal-strategy",title:"個人策略配置待檢視",detail:a.direction==="reduce"?"衛星配置或集中度超過自訂上限":"核心配置低於自訂目標",target:"lab",count:1});
 }
 const targets=state.strategyLab?.targets??[];
 if(targets.length&&quotes&&!quotes.offlineFallback&&Number.isFinite(Date.parse(quotes.generatedAt))&&!shouldRejectStaleClosingCache(quotes,now)){
  const latest=cacheMarketFreshness(quotes,now);
  const hits=targets.filter(t=>{
   const matches=quotes.quotes.filter(q=>q.market===t.venue&&q.code.trim().toUpperCase()===t.symbol.trim().toUpperCase()&&q.date===latest[t.venue]);
   return matches.length===1&&Number.isFinite(matches[0]!.close)&&matches[0]!.close>0&&matches[0]!.close<=t.firstPrice;
  });
  if(hits.length)tasks.push({id:"watch",title:"觀察價條件達成",detail:hits.slice(0,2).map(t=>t.symbol+" "+t.name).join("、")+" · 官方收盤價，非即時訊號",target:"lab",count:hits.length});
 }
 return tasks;
}
