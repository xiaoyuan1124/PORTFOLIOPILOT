// Only explicit official net-share fields are accepted. No positional guesses.
const normal=v=>String(v??"").replace(/<[^>]+>/g,"").replace(/\s/g,"").replaceAll("（","(").replaceAll("）",")");
function int(v){const s=String(v??"").trim().replaceAll(",","");return /^[-+]?\d+$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;}
export function dealerNet(fields,row,foreign,trust){
 const names=fields.map(normal);
 function one(allowed){const indices=names.flatMap((s,i)=>allowed.includes(s)?[i]:[]);return indices.length===1?int(row[indices[0]]):null;}
 const direct=one(["自營商買賣超股數","自營商買賣超股數合計","自營商淨買股數合計","自營商淨買賣股數合計"]);
 const own=one(["自營商買賣超股數(自行買賣)","自營商(自行買賣)買賣超股數","自營商自行買賣淨買股數"]);
 const hedge=one(["自營商買賣超股數(避險)","自營商(避險)買賣超股數","自營商避險淨買股數"]);
 const total=one(["三大法人買賣超股數","三大法人買賣超股數合計"]);
 const candidates=[direct,own!==null&&hedge!==null?own+hedge:null,total!==null&&Number.isSafeInteger(foreign)&&Number.isSafeInteger(trust)?total-foreign-trust:null].filter(v=>v!==null);
 return candidates.length&&candidates.every(v=>Number.isSafeInteger(v)&&v===candidates[0])?candidates[0]:null;
}
