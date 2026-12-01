import {describe,it,expect} from "vitest";
import {emptyState} from "./demo-data";
import {snapshotCoverage,snapshotPlot,snapshotComparisonLabel,recoverMissingSnapshots} from "./snapshot-history";
const row=(date:string,total=100)=>({date,total,cost:90,gain:total-90,usdTwd:32});
describe("historical NAV integrity",()=>{
 it("counts gaps and never invents values",()=>{const rows=[row("2026-11-27"),row("2026-11-30")];expect(snapshotCoverage(rows)).toEqual({known:2,missing:2,gaps:[{from:"2026-11-28",to:"2026-11-29",days:2}]});expect(snapshotPlot(rows.map(s=>({date:s.date,value:s.total}))).map(s=>s.value)).toEqual([100,null,100]);expect(snapshotComparisonLabel(rows)).toContain("2026-11-27 → 2026-11-30");});
 it("labels adjacent dates",()=>expect(snapshotComparisonLabel([row("2026-11-29"),row("2026-11-30")])).toBe("最近一日淨值變動"));
 it("handles leap day",()=>expect(snapshotCoverage([row("2024-03-01"),row("2024-02-28")]).missing).toBe(1));
 it("only restores missing dates",()=>{const current={...emptyState,snapshots:[row("2026-11-28"),row("2026-11-30")]};const archived={...emptyState,usdTwd:40,snapshots:[row("2026-11-27"),row("2026-11-28",150),row("2026-12-01"),row("2026-12-02")]};const r=recoverMissingSnapshots(current,archived,"2026-12-01");expect(r.added.map(s=>s.date)).toEqual(["2026-11-27"]);expect(r.conflicts).toEqual(["2026-11-28"]);expect(r.futureOrToday).toBe(2);expect(r.state.usdTwd).toBe(current.usdTwd);expect(r.state.snapshots[1]).toEqual(current.snapshots[0]);expect(current.snapshots).toHaveLength(2);});
 it("rejects demo mixing",()=>expect(()=>recoverMissingSnapshots(emptyState,{...emptyState,dataMode:"demo"},"2026-12-01")).toThrow());
 it("rejects inconsistent arithmetic",()=>expect(()=>recoverMissingSnapshots(emptyState,{...emptyState,snapshots:[{...row("2026-11-27"),gain:99}]},"2026-12-01")).toThrow());
});

 it("leaves current snapshots intact when capacity would overflow",()=>{const snapshots=Array.from({length:1825},(_,i)=>row(new Date(Date.UTC(2020,0,1+i)).toISOString().slice(0,10)));const current={...emptyState,snapshots};expect(()=>recoverMissingSnapshots(current,{...emptyState,snapshots:[row("2019-12-31")]},"2026-12-01")).toThrow();expect(current.snapshots).toHaveLength(1825);});
