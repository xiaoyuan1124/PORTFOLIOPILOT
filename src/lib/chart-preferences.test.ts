import {describe,it,expect} from "vitest";import {parseProPreferences,parseSimplePreferences,parseChartMode,DEFAULT_PRO} from "./chart-preferences";
describe("chart presentation preferences",()=>{
 it("uses safe defaults for missing or corrupt state",()=>{expect(parseProPreferences(null)).toEqual(DEFAULT_PRO);expect(parseProPreferences({period:"hour",count:9999,mode:"bad"})).toEqual(DEFAULT_PRO);});
 it("preserves valid preferences and allows intentionally empty indicators",()=>{expect(parseProPreferences({period:"week",mode:"close",count:30,settings:[],log:true,showLevels:false})).toEqual({period:"week",mode:"close",count:30,settings:[],log:true,showLevels:false});});
 it("rejects unknown and duplicate indicators",()=>{expect(parseProPreferences({settings:[{id:"ma",n:20,key:1},{id:"ma",n:30,key:1},{id:"constructor",n:20,key:2},{id:"rsi",n:0,key:3}]}).settings).toEqual([{id:"ma",n:20,key:1}]);});
 it("validates simple mode without inventing prices",()=>{expect(parseSimplePreferences({period:"month",mode:"close",count:120,mas:["ma20","ma20","bad"]})).toEqual({period:"month",mode:"close",count:120,mas:["ma20"]});expect(parseChartMode("simple")).toBe(false);expect(parseChartMode("pro")).toBe(true);});
});
it("defaults new and unknown chart preferences to simple while preserving explicit pro selection",()=>{expect(parseChartMode(null)).toBe(false);expect(parseChartMode("invalid")).toBe(false);expect(parseChartMode("pro")).toBe(true);});
