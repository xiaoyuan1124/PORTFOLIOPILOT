// Verified public issuer links; a link does not imply automated coverage.
export const additionalEtfSources:Record<string,{name:string;url:string}> = {
 "00411A":{name:"統一投信申購買回清單",url:"https://www.ezmoney.com.tw/ETF/Transaction/PCF"},
 "00412A":{name:"安聯投信官方持股頁",url:"https://etf.allianzgi.com.tw/etf-info/E0004?tab=6"},
 "00418A":{name:"復華投信申購買回清單",url:"https://www.fhtrust.com.tw/ETF/trade_list"},
 "0050":{name:"元大投信持股比重",url:"https://www.yuantaetfs.com/product/detail/0050/ratio"},
 "0056":{name:"元大投信持股比重",url:"https://www.yuantaetfs.com/product/detail/0056/ratio"},
 "00878":{name:"國泰投信官方 ETF 頁",url:"https://www.cathaysite.com.tw/ETF/detail/ECN"},
 "009827":{name:"玉山投信官方 ETF 頁",url:"https://www.esunam.com/act/etf_009827/"},
 ...Object.fromEntries(["006208","0052","00692","0057"].map(symbol=>[symbol,{name:"富邦投信基金資產",url:"https://websys.fsit.com.tw/FubonETF/Trade/Assets.aspx?stkId="+symbol+"&lan=TW"}]))
};
