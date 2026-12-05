import type {Holding,AppState} from "./types";
import {accountName,holdingIdentityKey} from "./local-data";
export function manualUsSecurity(state:AppState,input:{symbol:string;name:string;type:"stock"|"etf";account:string;price:number;date:string}):{holding?:Holding;position?:Omit<Holding,"id"|"quantity"|"averageCost">;error?:string}{
 const symbol=input.symbol.trim().toUpperCase(),name=input.name.trim();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||!name||name.length>100)return {error:"請核對美股代號與完整名稱。"};
 if(!Number.isFinite(input.price)||input.price<=0)return {error:"請輸入實際美元成交價。"};
 const account=accountName(input.account);
 const matches=state.holdings.filter(h=>h.type!=="cash"&&holdingIdentityKey(h)===holdingIdentityKey({market:"US",symbol,account}));
 if(matches.length>1||matches.some(h=>h.currency!=="USD"||h.type!==input.type))return {error:"同帳戶已有重複或類型不一致的部位，請先核對。"};
 if(matches.length)return {holding:matches[0]};
 return {position:{symbol,name,type:input.type,market:"US",currency:"USD",account,sector:"未分類",price:input.price,priceSource:"manual",priceAsOf:input.date}};
}
