import {personalStrategySchema,personalStrategyRevisionsSchema,type PersonalStrategy} from "./personal-strategy-schema";
import type {AppState} from "./types";

export function savePersonalStrategyRevision(state:AppState,profile:PersonalStrategy,savedAt:string,reason:string){
 const next=personalStrategySchema.parse(profile);
 const old=state.personalStrategy?personalStrategySchema.parse(state.personalStrategy):null;
 const prior=[...(state.personalStrategyRevisions??[])];
 const same=old!==null&&JSON.stringify(old)===JSON.stringify(next);
 // Older backups have no authoritative time for their previous strategy.
 if(!prior.length&&old&&!same)prior.push({revision:1,savedAt:null,reason:"舊版策略（開始日期未記錄）",profile:old});
 if(!same||!prior.length){
  if(prior.length>=500)throw Error("策略版本已達 500 筆上限；未覆蓋原本紀錄。");
  prior.push({revision:prior.length+1,savedAt,reason:reason.trim(),profile:next});
 }
 return {...state,personalStrategy:next,personalStrategyRevisions:personalStrategyRevisionsSchema.parse(prior)};
}
