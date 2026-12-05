import type {Holding} from "./types";
export function positionProfit(h:Holding,usdTwd:number){
 if(h.type==="cash"||![h.quantity,h.price,h.averageCost].every(Number.isFinite)||h.quantity<=0||h.price<=0||h.averageCost<=0||(h.currency==="USD"&&(!Number.isFinite(usdTwd)||usdTwd<=0)))return null;
 const native=(h.price-h.averageCost)*h.quantity,fx=h.currency==="USD"?usdTwd:1;
 return {native,twd:native*fx,pct:(h.price/h.averageCost-1)*100};
}
/** Historical helper name; semantic classes now follow the device-local market color convention. */
export const taiwanPnlClass=(value:number)=>value>0?"wb-price-up":value<0?"wb-price-down":"wb-price-flat";
export function signedAmount(v:number,currency:string){
 const value=Math.abs(v).toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:2});
 return (v>0?"+":v<0?"−":"")+currency+" "+value;
}
export function exactUnit(v:number,currency:string){return currency+" "+v.toLocaleString("zh-TW",{minimumFractionDigits:2,maximumFractionDigits:6});}
