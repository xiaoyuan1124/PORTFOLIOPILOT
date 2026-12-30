import {describe,expect,it} from "vitest";
import {etfResearchPresentation,filterEtfDirectory} from "./etf-research-presentation";
import type {EtfDirectoryEntry} from "./research-priority";
const entries:EtfDirectoryEntry[]=[{key:"TW:00412A",symbol:"00412A",name:"安聯亞半導體",market:"TW",venue:"TWSE",held:true,watched:false,ambiguous:false,hasComposition:false,disclosureKind:"assets"},{key:"US:QQQM",symbol:"QQQM",name:"Invesco NASDAQ 100 ETF",market:"US",venue:null,held:false,watched:false,ambiguous:false,hasComposition:false}];
describe("ETF research presentation",()=>{
 it("uses existing density to vary information priority without removing advanced research",()=>{
  expect(etfResearchPresentation("comfortable")).toMatchObject({initialRows:5,initialFocus:"etf-constituent-list"});
  expect(etfResearchPresentation("standard")).toMatchObject({initialRows:10,initialFocus:"all"});
  expect(etfResearchPresentation("professional")).toMatchObject({initialRows:20,initialFocus:"all"});
 });
 it("searches names and symbols without switching the selected security",()=>{
  const filtered=filterEtfDirectory(entries," qq ", "TW:00412A");
  expect(filtered.matches.map(e=>e.key)).toEqual(["US:QQQM"]);
  expect(filtered.options.map(e=>e.key)).toEqual(["TW:00412A","US:QQQM"]);
  expect(filterEtfDirectory(entries,"半導體","TW:00412A").matches).toHaveLength(1);
 });
 it("keeps the selection on empty matches and does not invent options",()=>{
  expect(filterEtfDirectory(entries,"missing","TW:00412A")).toEqual({matches:[],options:[entries[0]]});
  expect(filterEtfDirectory(entries,"missing","US:UNKNOWN")).toEqual({matches:[],options:[]});
  expect(filterEtfDirectory(entries,"","TW:00412A").options).toEqual(entries);
 });
});

it("filters by ownership and verified analysis without losing a selected security",()=>{
 expect(filterEtfDirectory(entries,"","US:QQQM","held").matches.map(e=>e.key)).toEqual(["TW:00412A"]);
 expect(filterEtfDirectory(entries,"","US:QQQM","verified").options.map(e=>e.key)).toEqual(["US:QQQM","TW:00412A"]);
 expect(filterEtfDirectory(entries,"","TW:00412A","unverified").matches.map(e=>e.key)).toEqual(["US:QQQM"]);
 expect(filterEtfDirectory(entries,"qq","","verified").matches).toEqual([]);
});
