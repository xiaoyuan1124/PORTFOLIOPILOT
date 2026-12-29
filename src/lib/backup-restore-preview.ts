import type {AppState} from "./types";
import {parseBackup} from "./local-data";
import {serializeStoredState} from "./storage";

type Row={label:string;before:number;after:number;added:number;removed:number;changed:number};
function compare<T>(label:string,before:readonly T[],after:readonly T[],key:(v:T)=>string):Row{
 const a=new Map(before.map(v=>[key(v),JSON.stringify(v)])),b=new Map(after.map(v=>[key(v),JSON.stringify(v)]));
 return {label,before:before.length,after:after.length,added:[...b.keys()].filter(k=>!a.has(k)).length,removed:[...a.keys()].filter(k=>!b.has(k)).length,changed:[...b.keys()].filter(k=>a.has(k)&&a.get(k)!==b.get(k)).length};
}
const fields=new Set(["holdings","etfCompositions","watchlist","strategyLab","personalStrategy","personalStrategyRevisions","personalTradePlans","journal","activities","snapshots","allocationTargets","usdTwd","dataMode"]);
export function prepareBackupRestore(current:AppState,text:string,fileName:string){
 const raw:unknown=JSON.parse(text);
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("備份必須是 JSON 物件。");
 const root=raw as Record<string,unknown>;
 const wrapped=Object.hasOwn(root,"version")||Object.hasOwn(root,"state");
 if(wrapped&&Object.keys(root).some(k=>!["version","exportedAt","state"].includes(k)))throw Error("備份含有未辨識的外層欄位，避免還原時遺失資料。");
 const payload=wrapped?root.state:root;
 if(!payload||typeof payload!=="object"||Array.isArray(payload))throw Error("備份缺少有效的投資資料。");
 const record=payload as Record<string,unknown>;
 if(Object.keys(record).some(k=>!fields.has(k)))throw Error("備份含有未辨識的資料欄位，請使用相容版本。");
 const incoming=parseBackup(text);
 // Compare normalized state so legacy defaults do not create false diffs.
 const before=parseBackup(serializeStoredState(current));
 const after=parseBackup(serializeStoredState(incoming));
 const rows=[
 compare("持股與現金",before.holdings,after.holdings,v=>v.id),
 compare("交易與現金流",before.activities,after.activities,v=>v.id),
 compare("自選清單",before.watchlist??[],after.watchlist??[],v=>v.venue+":"+v.symbol.trim().toUpperCase()),
 compare("投資筆記",before.journal,after.journal,v=>v.id),
 compare("淨值快照",before.snapshots,after.snapshots,v=>v.date),
 compare("ETF 成分資料",before.etfCompositions,after.etfCompositions,v=>v.id),
 compare("配置目標",before.allocationTargets??[],after.allocationTargets??[],v=>v.key.toLowerCase()),
 compare("策略觀察價",before.strategyLab?.targets??[],after.strategyLab?.targets??[],v=>v.venue+":"+v.symbol),
 compare("策略參數",before.strategyLab?.profiles??[],after.strategyLab?.profiles??[],v=>v.id),
 compare("個人投資策略",before.personalStrategy?[before.personalStrategy]:[],after.personalStrategy?[after.personalStrategy]:[],()=> "personal"),
 compare("個人策略版本",before.personalStrategyRevisions??[],after.personalStrategyRevisions??[],v=>String(v.revision)),
 compare("交易前計畫與成交配對",before.personalTradePlans??[],after.personalTradePlans??[],v=>v.id)
 ];
 const beforeSignature=serializeStoredState(before),afterSignature=serializeStoredState(after);
 return {fileName,version:wrapped?String(root.version):"舊版原始資料",exportedAt:wrapped&&typeof root.exportedAt==="string"?root.exportedAt:null,rows,
  beforeSignature,afterSignature,incoming:after,identical:beforeSignature===afterSignature,
  missingFields:[...fields].filter(k=>!Object.hasOwn(record,k)),beforeMode:before.dataMode??"personal",afterMode:after.dataMode??"personal",
  beforeFx:before.usdTwd,afterFx:after.usdTwd,activeStrategyChanged:before.strategyLab?.activeProfileId!==after.strategyLab?.activeProfileId};
}
export type BackupRestorePreview=ReturnType<typeof prepareBackupRestore>;
export function confirmBackupRestore(current:AppState,preview:BackupRestorePreview,acknowledged:boolean):AppState{
 if(!acknowledged)throw Error("請確認完整覆蓋的影響。");
 if(serializeStoredState(current)!==preview.beforeSignature)throw Error("預覽後本機資料已變動，請重新選擇備份。");
 if(serializeStoredState(preview.incoming)!==preview.afterSignature)throw Error("備份預覽已變動，請重新選擇備份。");
 if(preview.identical)throw Error("備份與目前資料相同，無需覆蓋。");
 return parseBackup(preview.afterSignature);
}
