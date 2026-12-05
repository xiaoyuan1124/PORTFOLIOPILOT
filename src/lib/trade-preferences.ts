/** Only remember a successful account choice, never trade amounts or confirmations. */
export const TRADE_ACCOUNT_KEY="portfoliopilot:trade-accounts:v1";
export type TradeCurrency="TWD"|"USD";
export type TradeAccounts=Partial<Record<TradeCurrency,string>>;
export function parseTradeAccounts(raw:unknown):TradeAccounts{
 const out:TradeAccounts={};if(!raw||typeof raw!=="object"||Array.isArray(raw))return out;
 const record=raw as Record<string,unknown>;
 for(const currency of ["TWD","USD"] as const){const value=record[currency];if(typeof value==="string"&&value.trim()&&value.length<=100)out[currency]=value;}
 return out;
}
export function preferredTradeAccount(accounts:readonly string[],preferences:TradeAccounts,currency:TradeCurrency,professional:boolean):string{
 const remembered=preferences[currency];
 if(professional&&remembered&&accounts.includes(remembered))return remembered;
 return accounts.length===2?accounts[1]!:"預設帳戶";
}
export function readTradeAccounts():TradeAccounts{try{return parseTradeAccounts(JSON.parse(localStorage.getItem(TRADE_ACCOUNT_KEY)??"null"));}catch{return {};}}
export function rememberTradeAccount(currency:TradeCurrency,account:string){try{const next=parseTradeAccounts({...readTradeAccounts(),[currency]:account});localStorage.setItem(TRADE_ACCOUNT_KEY,JSON.stringify(next));}catch{/* no preference may block a completed trade */}}
export function hasTradeDraft(fields:readonly string[],manualConfirmed=false,fundingConfirmed=false){return fields.some(value=>value.trim().length>0)||manualConfirmed||fundingConfirmed;}
