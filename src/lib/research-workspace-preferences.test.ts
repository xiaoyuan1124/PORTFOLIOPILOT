import {describe,expect,it} from "vitest";
import {RESEARCH_PREFERENCE_KEYS,readResearchPreferences,resetResearchPreferences} from "./research-workspace-preferences";
import {RESEARCH_TOOL_KEYS} from "./research-tool-order";
function fixture(failOnce=false){
 const data=new Map<string,string>(RESEARCH_PREFERENCE_KEYS.map((key,index)=>[key,index===0?"financial":index===1?"etf-sector-panel":JSON.stringify(["unknown"])]));
 data.set("portfoliopilot:v1",'{"holdings":[{"quantity":100}],"activities":[],"snapshots":[]}');
 data.set("portfoliopilot:density:v1","professional");
 data.set("portfoliopilot:theme","dark");
 let failed=false;
 const storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);},removeItem:(key:string)=>{if(failOnce&&!failed&&key===RESEARCH_PREFERENCE_KEYS[2]){failed=true;throw Error("blocked");}data.delete(key);}};
 return {data,storage};
}
describe("research workspace preference center",()=>{
 it("reads existing validated preferences without changing storage",()=>{
  const {data,storage}=fixture(),before=[...data];
  const prefs=readResearchPreferences(storage);
  expect(prefs.stock).toBe("financial");expect(prefs.etf).toBe("etf-sector-panel");
  expect(prefs.tools).toEqual(RESEARCH_TOOL_KEYS);
  expect(prefs.stockCards).toHaveLength(6);expect(prefs.etfCards).toHaveLength(4);
  expect([...data]).toEqual(before);
 });
 it("resets only the five research keys and leaves financial and other settings intact",()=>{
  const {data,storage}=fixture();
  const retained=[...data].filter(([key])=>!RESEARCH_PREFERENCE_KEYS.some(k=>k===key));
  expect(resetResearchPreferences(storage)).toEqual({ok:true});
  expect([...data]).toEqual(retained);
  expect(readResearchPreferences(storage).stock).toBeNull();
  expect(readResearchPreferences(storage).etf).toBeNull();
 });
 it("restores previous values after an interrupted reset",()=>{
  const {data,storage}=fixture(true),before=new Map(data);
  expect(resetResearchPreferences(storage)).toEqual({ok:false,restored:true});
  expect(data).toEqual(before);
 });
});
