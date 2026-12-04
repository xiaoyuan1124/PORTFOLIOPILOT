import {describe,it,expect} from "vitest";
import {manualUsSecurity} from "./manual-us-security";
import {emptyState} from "./demo-data";
import {applyQuickTrade} from "./quick-trade";
import {localDateKey} from "./calc";
import {appStateSchema} from "./schema";
const input={symbol:" voo ",name:"Vanguard S&P 500 ETF",type:"etf" as const,account:"A",price:500,date:localDateKey()};
describe("manual USD opening trade",()=>{it("labels entered price as manual and safely records fractional shares",()=>{const p=manualUsSecurity(emptyState,input).position!;expect(p).toMatchObject({symbol:"VOO",market:"US",currency:"USD",priceSource:"manual"});const next=applyQuickTrade(emptyState,{id:"us",date:input.date,type:"buy",position:{...p,id:"us-pos"},quantity:.5,price:500,fee:1,tax:0,fxRate:32,funding:251,fundingConfirmed:true,note:""});expect(next.holdings.find(h=>h.id==="us-pos")?.quantity).toBe(.5);expect(appStateSchema.safeParse(next).success).toBe(true);expect(manualUsSecurity(next,input).holding?.id).toBe("us-pos");expect(manualUsSecurity(next,{...input,type:"stock"}).error).toBeTruthy();});it("rejects invalid symbol and price",()=>{expect(manualUsSecurity(emptyState,{...input,symbol:"?"}).error).toBeTruthy();expect(manualUsSecurity(emptyState,{...input,price:0}).error).toBeTruthy();});});
