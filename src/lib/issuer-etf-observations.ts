/** Dated issuer observations, never a full composition or current exposure.
 * Only factual rows manually reviewed from the source; no inferred ticker/ISIN. */
export type IssuerObservation={fundKey:string;kind:"partial_assets"|"rebalance_reference";asOf:string;reviewedOn:string;sourceName:string;sourceUrl:string;reportedTotal?:number;rows:readonly {name:string;weightPct:number;symbol?:string}[]};
export const issuerObservations:readonly IssuerObservation[]=[
 {fundKey:"US:QQQM",kind:"partial_assets",asOf:"2026-11-24",reviewedOn:"2026-12-05",sourceName:"Invesco 官方基金持股表（前十筆）",sourceUrl:"https://www.invesco.com/us/en/financial-products/etfs/invesco-nasdaq-100-etf.html",reportedTotal:105,rows:[
  {symbol:"AAPL",name:"Apple",weightPct:9.09},{symbol:"NVDA",name:"NVIDIA",weightPct:6.59},{symbol:"MSFT",name:"Microsoft",weightPct:6.49},{symbol:"AMZN",name:"Amazon",weightPct:4.79},{symbol:"TSLA",name:"Tesla",weightPct:3.55},{symbol:"MU",name:"Micron",weightPct:3.45},{symbol:"AMD",name:"AMD",weightPct:3.28},{symbol:"WMT",name:"Walmart",weightPct:3.12},{symbol:"META",name:"Meta Platforms",weightPct:3.08},{symbol:"GOOGL",name:"Alphabet",weightPct:2.88}
 ]},
 {fundKey:"TW:009827",kind:"rebalance_reference",asOf:"2026-11-13",reviewedOn:"2026-12-05",sourceName:"玉山投信 2026/11/16 定審公告",sourceUrl:"https://www.esunam.com/Unit/Detail2?cID=8711&fID=10003",rows:[
  {name:"SpaceX",weightPct:18.26},{name:"Microsoft",weightPct:9.66},{name:"NVIDIA",weightPct:9.52},{name:"Amazon",weightPct:6.60},{name:"Alphabet",weightPct:4.36},{name:"TSMC",weightPct:4.13},{name:"Broadcom",weightPct:4.10},{name:"Cisco",weightPct:3.77},{name:"Siemens",weightPct:2.28},{name:"Micron",weightPct:2.21}
 ]}
];
const dateOk=(value:string)=>/^20\d{2}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+"T00:00:00Z"))&&new Date(value+"T00:00:00Z").toISOString().slice(0,10)===value;
export function validateIssuerObservation(value:IssuerObservation,today:string){
 if(!dateOk(today)||!dateOk(value.asOf)||!dateOk(value.reviewedOn)||value.asOf>value.reviewedOn||value.reviewedOn>today)return null;
 if(!["partial_assets","rebalance_reference"].includes(value.kind)||!value.rows.length||value.rows.length>10||new Set(value.rows.map(r=>r.symbol??r.name)).size!==value.rows.length)return null;
 if(value.rows.some(r=>!r.name.trim()||!Number.isFinite(r.weightPct)||r.weightPct<=0||r.weightPct>100))return null;
 if(value.reportedTotal!==undefined&&(!Number.isInteger(value.reportedTotal)||value.reportedTotal<value.rows.length))return null;
 const sum=value.rows.reduce((n,r)=>n+r.weightPct,0);
 if(sum>100)return null;
 return {...value,rows:[...value.rows].sort((a,b)=>b.weightPct-a.weightPct),observedWeightPct:sum,unshownWeightPct:100-sum};
}
export function issuerObservationFor(key:string,today:string){
 const matches=issuerObservations.filter(r=>r.fundKey===key);
 return matches.length===1?validateIssuerObservation(matches[0]!,today):null;
}
