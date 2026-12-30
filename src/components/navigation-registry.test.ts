import {describe,it,expect} from "vitest";import {classicNav,workspaceNav,quickRoutes,workspaceTitles} from "./navigation-registry";
describe("canonical navigation",()=>{it("has one quick route per canonical task per layout",()=>{for(const workbench of [false,true]){const routes=quickRoutes(workbench);expect(new Set(routes.map(r=>r.id)).size).toBe(routes.length);}expect(quickRoutes(true).find(r=>r.id==="explore")).toMatchObject({kind:"workspace",key:"explore"});});it("preserves both layout navigation and settings",()=>{expect(classicNav).toHaveLength(5);expect(workspaceNav).toHaveLength(5);expect(workspaceTitles.assets).toBe("我的資產");expect(quickRoutes(true).map(r=>r.id)).toContain("settings");});});

it("makes strategy a first-level workspace destination and keeps watchlist as a quick research route",()=>{
 expect(workspaceNav.map(r=>r.label)).toEqual(["今日","資產","探索","策略","紀錄"]);
 expect(quickRoutes(true).find(r=>r.id==="watch")).toMatchObject({kind:"workspace",key:"watch"});
 expect(quickRoutes(true).filter(r=>r.id==="lab")).toHaveLength(1);
});
