// Research-only SEC Form N-PORT import. Series and ETF class mappings come from SEC filing indexes.
export const overseasEtfSources=[
 {key:"US:VOO",market:"US",symbol:"VOO",name:"Vanguard S&P 500 ETF",url:"https://advisors.vanguard.com/investments/products/voo/vanguard-sp-500-etf",filing:{cik:"36405",series:"S000002839",classId:"C000092055",indexUrl:"https://www.sec.gov/Archives/edgar/data/23217/000003640526000657/0000036405-26-000657-index.htm",asOf:"2026-09-30"}},
 {key:"US:QQQM",market:"US",symbol:"QQQM",name:"Invesco NASDAQ 100 ETF",url:"https://www.invesco.com/us/en/financial-products/etfs/invesco-nasdaq-100-etf.html",filing:{cik:"1378872",series:"S000069448",classId:"C000221604",indexUrl:"https://www.sec.gov/Archives/edgar/data/1378872/000137887226001969/0001378872-26-001969-index.htm",asOf:"2026-08-31"}},
 {key:"US:VXUS",market:"US",symbol:"VXUS",name:"Vanguard Total International Stock ETF",url:"https://advisors.vanguard.com/investments/products/vxus/vanguard-total-international-stock-etf"},
 {key:"TW:009827",market:"TW",symbol:"009827",name:"玉山未來全球算力",url:"https://www.esunam.com/act/etf_009827/"}
] as const;
type FundSource=(typeof overseasEtfSources)[number];
export type NportPosition={name:string;title:string;isin:string;cusip:string;ticker:string;country:string;weightPct:number;valueUsd:number;shares:number};
export type NportResearch={asOf:string;series:string;netAssets:number;rows:NportPosition[];excluded:number;totalPositions:number;stockWeightPct:number};
export const NPORT_FILE_LIMIT=15_000_000;
const dateOk=(v:string)=>/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"))&&new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const number=(v:string)=>{if(!/^-?\d+(?:\.\d+)?$/.test(v))throw Error("申報數值格式異常");const n=Number(v);if(!Number.isFinite(n))throw Error("申報數值無效");return n;};
const children=(node:Element,name:string)=>Array.from(node.children).filter(x=>x.localName===name);
const one=(node:Element,name:string)=>{const found=children(node,name);if(found.length!==1)throw Error("缺少唯一申報欄位："+name);return found[0]!;};
const field=(node:Element,name:string)=>one(node,name).textContent?.trim()??"";
const optional=(node:Element,name:string)=>{const found=children(node,name);if(found.length>1)throw Error("重複申報欄位："+name);return found[0]?.textContent?.trim()??"";};
export function parseNportResearch(xml:string,key:string,today:string):NportResearch{
 const source:FundSource|undefined=overseasEtfSources.find(s=>s.key===key);
 if(!source||!("filing" in source))throw Error("此基金尚無已核對 SEC series 身分");
 if(xml.length>NPORT_FILE_LIMIT||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("檔案過大或包含不支援 XML 宣告");
 const doc=new DOMParser().parseFromString(xml,"application/xml"),root=doc.documentElement;
 if(root.localName!=="edgarSubmission"||root.namespaceURI!=="http://www.sec.gov/edgar/nport"||doc.getElementsByTagName("parsererror").length)throw Error("請選擇 SEC 原始 NPORT-P XML，而非網頁或 PDF");
 const header=one(root,"headerData");
 if(!["NPORT-P","NPORT-P/A"].includes(field(header,"submissionType")))throw Error("非公開 N-PORT 申報");
 const form=one(root,"formData"),gen=one(form,"genInfo"),asOf=field(gen,"repPdDate"),series=field(gen,"seriesId");
 if(series!==source.filing.series||field(gen,"regCik").replace(/^0+/,"")!==source.filing.cik)throw Error("基金 series 或申報人不符");
 if(!dateOk(today)||!dateOk(asOf)||asOf>today)throw Error("申報資料日期不合法");
 const netAssets=number(field(one(form,"fundInfo"),"netAssets"));
 if(netAssets<=0)throw Error("基金淨資產無效");
 const positions=children(one(form,"invstOrSecs"),"invstOrSec");
 if(positions.length<5||positions.length>25000)throw Error("申報部位數量異常");
 const rows:NportPosition[]=[];
 for(const row of positions){
  if(field(row,"assetCat")!=="EC"||field(row,"issuerCat")!=="CORP"||field(row,"payoffProfile")!=="Long"||field(row,"units")!=="NS")continue;
  const valueUsd=number(field(row,"valUSD")),weightPct=number(field(row,"pctVal")),shares=number(field(row,"balance"));
  if(valueUsd<0||weightPct<0||shares<0||Math.abs(valueUsd/netAssets*100-weightPct)>0.02)throw Error("股票權重與申報淨資產不符");
  const ids=children(row,"identifiers")[0];
  const identifier=(name:string)=>ids?children(ids,name)[0]?.getAttribute("value")?.trim()??"":"";
  const name=field(row,"name"),title=field(row,"title"),isin=identifier("isin"),cusip=optional(row,"cusip"),ticker=identifier("ticker"),country=optional(row,"invCountry");
  if(!name||!title)throw Error("缺少股票名稱");
  rows.push({name,title,isin,cusip,ticker,country,weightPct,valueUsd,shares});
 }
 if(!rows.length)throw Error("無可讀取的多頭公司股票");
 return {asOf,series,netAssets,rows:rows.sort((a,b)=>b.weightPct-a.weightPct),excluded:positions.length-rows.length,totalPositions:positions.length,stockWeightPct:rows.reduce((sum,r)=>sum+r.weightPct,0)};
}
