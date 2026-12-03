import {describe,it,expect} from "vitest";
import {demoState,emptyState} from "./demo-data";
import {serializeBackup} from "./local-data";
import {prepareBackupRestore,confirmBackupRestore} from "./backup-restore-preview";
describe("safe backup restore preview",()=>{
 it("shows removals, changes, additions and preserves current data until explicit confirmation",()=>{
  const current={...demoState,dataMode:"personal" as const};
  const incoming={...current,holdings:current.holdings.slice(1).map((h,i)=>i===0?{...h,price:h.price+1}:h),journal:[],usdTwd:33};
  const before=JSON.stringify(current),p=prepareBackupRestore(current,serializeBackup(incoming),"backup.json");
  expect(p.rows.find(r=>r.label==="持股與現金")).toMatchObject({removed:1,changed:1,added:0});
  expect(p.rows.find(r=>r.label==="投資筆記")?.removed).toBe(current.journal.length);
  expect(p.afterFx).toBe(33);
  expect(()=>confirmBackupRestore(current,p,false)).toThrow(/確認/);
  expect(confirmBackupRestore(current,p,true)).toEqual({...incoming,watchlist:incoming.watchlist??[]});
  expect(JSON.stringify(current)).toBe(before);
 });
 it("rejects a stale preview even when the holding count has not changed",()=>{
  const p=prepareBackupRestore(demoState,serializeBackup(emptyState),"empty.json");
  expect(()=>confirmBackupRestore({...demoState,usdTwd:34},p,true)).toThrow(/已變動/);
 });
 it("blocks identical and tampered previews",()=>{
  const same=prepareBackupRestore(demoState,serializeBackup(demoState),"same.json");
  expect(same.identical).toBe(true);
  expect(()=>confirmBackupRestore(demoState,same,true)).toThrow(/相同/);
  const p=prepareBackupRestore(demoState,serializeBackup(emptyState),"empty.json");
  expect(()=>confirmBackupRestore(demoState,{...p,incoming:{...p.incoming,usdTwd:34}},true)).toThrow(/預覽已變動/);
 });
 it("rejects unrecognized top-level fields and future versions without discarding data",()=>{
  const raw=JSON.parse(serializeBackup(demoState));
  expect(()=>prepareBackupRestore(emptyState,JSON.stringify({...raw,version:99}),"future.json")).toThrow();
  expect(()=>prepareBackupRestore(emptyState,JSON.stringify({...raw,state:{...raw.state,unknownLedger:[]}}),"unknown.json")).toThrow(/未辨識/);
 });
 it("identifies older backups with omitted optional fields",()=>{
  const raw=JSON.parse(serializeBackup(demoState));
  delete raw.state.watchlist;
  delete raw.state.strategyLab;
  const p=prepareBackupRestore(demoState,JSON.stringify(raw),"legacy.json");
  expect(p.missingFields).toContain("watchlist");
  expect(p.missingFields).toContain("strategyLab");
 });
});
