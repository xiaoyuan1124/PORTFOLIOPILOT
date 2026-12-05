import {describe,it,expect} from "vitest";
import {parseTradeAccounts,preferredTradeAccount,hasTradeDraft} from "./trade-preferences";
describe("quick trade local preferences",()=>{
 it("accepts only bounded account names and currency fields",()=>{expect(parseTradeAccounts({TWD:"券商A",USD:"券商B",price:100,confirmed:true})).toEqual({TWD:"券商A",USD:"券商B"});expect(parseTradeAccounts({TWD:" ",USD:123})).toEqual({});expect(parseTradeAccounts({TWD:"x".repeat(101)})).toEqual({});});
 it("uses remembered account only for professional mode, matching currency and available accounts",()=>{const a=["預設帳戶","券商A","券商B"];const prefs={TWD:"券商A",USD:"券商B"};expect(preferredTradeAccount(a,prefs,"TWD",true)).toBe("券商A");expect(preferredTradeAccount(a,prefs,"USD",true)).toBe("券商B");expect(preferredTradeAccount(a,prefs,"USD",false)).toBe("預設帳戶");expect(preferredTradeAccount(["預設帳戶","券商A"],prefs,"USD",true)).toBe("券商A");});
 it("identifies entered amounts and explicit confirmations even when incomplete",()=>{expect(hasTradeDraft([""," "] )).toBe(false);expect(hasTradeDraft(["0"])).toBe(true);expect(hasTradeDraft([""],true)).toBe(true);expect(hasTradeDraft([""],false,true)).toBe(true);});
});
