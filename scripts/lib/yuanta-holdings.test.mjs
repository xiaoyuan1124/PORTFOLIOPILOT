import {describe,it,expect} from "vitest";
import {parseYuantaStockComposition} from "./yuanta-holdings.mjs";
const source={etfSymbol:"0050",fundId:"1066",minStocks:6,etfName:"元大台灣50",sourceName:"元大投信官方持股",sourceUrl:"https://www.yuantaetfs.com/product/detail/0050/ratio"};
const row=(code,name,weight,qty)=>[`<span class="d-md-none">商品代碼</span><span>${code}</span>`,`<span class="d-md-none">商品名稱</span><span>${name}</span>`,`<span class="d-md-none">商品數量</span><span>${qty}</span>`,`<span class="d-md-none">商品權重</span><span>${weight}</span>`].join("");
const full=Array.from({length:6},(_,i)=>({code:String(2330+i),name:"公司"+i,weight:15,qty:100+i}));
const html="<h2><span class='kid'>0050</span>基金簡稱：<span>元大台灣50</span></h2><h3>基金權重-股票</h3><div>交易日期: <br>2026/12/29</div>"+full.slice(0,5).map(v=>row(v.code,v.name,v.weight,v.qty)).join("")+"<h3>基金權重-期貨</h3><script>window.__NUXT__=(function(a,b){return{FundWeights:{Summary:{code:a},StockWeights:["+full.map(v=>`{code:"${v.code}",ym:null,name:"${v.name}",ename:"",weights:15,qty:${v.qty}}`).join(",")+"],FutureWeights:[]},routePath:b}}(\"1066\",\"/product/detail/0050/ratio\"));</script>";
describe("Yuanta official SSR holdings data",()=>{
 it("reads the expanded stock list and verifies the visible rows, not only the five preview rows",()=>{
  const result=parseYuantaStockComposition({html,...source});
  expect(result.asOf).toBe("2026-12-29");
  expect(result.constituents).toHaveLength(6);
  expect(result.constituents[5]).toMatchObject({symbol:"2335",weightPct:15});
 });
 it("rejects identity mismatch, mismatched displayed weight, and executable state expressions",()=>{
  expect(()=>parseYuantaStockComposition({html,...source,etfSymbol:"0056"})).toThrow();
  expect(()=>parseYuantaStockComposition({html:html.replace("商品權重</span><span>15","商品權重</span><span>99"),...source})).toThrow();
  expect(()=>parseYuantaStockComposition({html:html.replace('}("1066",','}(doSomething(),'),...source})).toThrow();
 });
 it.each(["00713","006203"])("accepts a verified five- or six-digit ETF identity: %s",(symbol)=>{
  const fundHtml=html.replaceAll("0050",symbol);
  const result=parseYuantaStockComposition({...source,html:fundHtml,etfSymbol:symbol,sourceUrl:source.sourceUrl.replace("0050",symbol)});
  expect(result.etfSymbol).toBe(symbol);expect(result.constituents).toHaveLength(6);
  expect(()=>parseYuantaStockComposition({...source,html:fundHtml.replace("/product/detail/"+symbol+"/ratio","/product/detail/0050/ratio"),etfSymbol:symbol})).toThrow();
 });
 it("does not count zero-weight rows toward a verified stock minimum",()=>{
  const zeroHtml=html.replaceAll("商品權重</span><span>15","商品權重</span><span>18").replaceAll("weights:15","weights:18").replace('name:"公司5",ename:"",weights:18','name:"公司5",ename:"",weights:0');
  expect(()=>parseYuantaStockComposition({...source,html:zeroHtml})).toThrow("coverage insufficient");
 });
});

