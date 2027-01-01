import {describe,expect,it} from "vitest";
import {stockResearchPresentation} from "./stock-research-presentation";
import {DEFAULT_HOME,homeModulePresentation,moveHomeModule,toggleHomeModule,homeDailyMoveLimit,homePriorityPresentation} from "./home-modules";
describe("shared research and home presentation",()=>{
 it("keeps standard research behavior for both layouts",()=>{
  expect(stockResearchPresentation("standard",false)).toEqual({initialTab:"all",showAllTab:true,decisionFirst:false});
  expect(stockResearchPresentation("standard",true)).toEqual({initialTab:"overview",showAllTab:false,decisionFirst:false});
 });
 it("starts comfortable stock research with the decision panel and offers full research",()=>{
  for(const workbench of [false,true])expect(stockResearchPresentation("comfortable",workbench)).toEqual({initialTab:"overview",showAllTab:true,decisionFirst:true});
 });
 it("starts professional stock research with all financial and flow sections",()=>{
  for(const workbench of [false,true])expect(stockResearchPresentation("professional",workbench)).toEqual({initialTab:"all",showAllTab:true,decisionFirst:false});
 });
 it("never hides the mandatory risk module or loses optional modules across modes",()=>{
  for(const density of ["comfortable","standard","professional"] as const){
   const p=homeModulePresentation(DEFAULT_HOME,density);
   expect([...p.primary,...p.secondary].sort()).toEqual([...DEFAULT_HOME.order].sort());
   expect(p.primary).toEqual(density==="professional"?["drivers"]:density==="comfortable"?["priority","drivers","market"]:["drivers","priority","market"]);expect(p.secondary).toEqual(density==="professional"?["market","priority"]:[]);
  }
 });
 it("distinguishes guided, standard, and analytical priority modes without hiding caveats",()=>{
  expect(homePriorityPresentation("comfortable")).toEqual({heading:"下一步：先核對",initialLimit:1,showRiskMetrics:false,chartInitiallyExpanded:false});
  expect(homePriorityPresentation("standard")).toEqual({heading:"投資待核對事項",initialLimit:2,showRiskMetrics:false,chartInitiallyExpanded:true});
  expect(homePriorityPresentation("professional")).toEqual({heading:"風險與資料核對",initialLimit:Infinity,showRiskMetrics:true,chartInitiallyExpanded:true});
 });
 it("uses separate initial daily mover limits",()=>{expect(["comfortable","standard","professional"].map(d=>homeDailyMoveLimit(d as "comfortable"|"standard"|"professional"))).toEqual([4,8,12]);});
 it("preserves explicit custom order and hidden modules regardless of density",()=>{
  const prefs=toggleHomeModule(moveHomeModule(DEFAULT_HOME,"priority",-1),"drivers");
  const original=JSON.stringify(prefs);
  for(const density of ["comfortable","standard","professional"] as const)expect(homeModulePresentation(prefs,density)).toEqual({layout:"custom",primary:["priority","market"],secondary:[]});
  expect(JSON.stringify(prefs)).toBe(original);
 });
});
