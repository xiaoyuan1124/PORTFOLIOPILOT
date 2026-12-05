import {describe,it,expect} from "vitest";
import {parseStockSession,parseEtfSession,stockSection,etfSection} from "./research-session";
describe("local research continuation",()=>{
 it("validates identity and preserves a chosen stock section",()=>{expect(parseStockSession({key:"TWSE:2330",section:"financial"})).toEqual({key:"TWSE:2330",section:"financial"});for(const key of ["2330","TW:2330","TWSE:2330<script>","US:TSLA"])expect(parseStockSession({key,section:"flow"})).toBeNull();});
 it("preserves ETF identity, selected section and bounded query",()=>{expect(parseEtfSession({key:"TW:00935",section:"etf-constituent-list",query:"台積電"})).toEqual({key:"TW:00935",section:"etf-constituent-list",query:"台積電"});expect(parseEtfSession({key:"US:QQQM",section:"bad",query:"x".repeat(200)})).toEqual({key:"US:QQQM",section:"all",query:"x".repeat(120)});expect(parseEtfSession({key:"TWSE:00935"})).toBeNull();});
 it("does not restore a section unavailable in the current layout",()=>{expect(stockSection("all",true)).toBe("overview");expect(stockSection("flow",true)).toBe("flow");expect(etfSection("unknown")).toBe("all");expect(parseEtfSession(null)).toBeNull();});
});
