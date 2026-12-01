import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { emptyState } from "./demo-data";
import { getBeforeReplacementState, getCurrentStoredRaw, getRecoveryBackupRaw, loadInitialState, preserveBeforeReplacement, saveState, saveStateIfUnchanged, StalePortfolioError } from "./storage";

class MemoryStorage {
  private values = new Map<string, string>();
  failWrites = false;
  failReads = false;

  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  getItem(key: string) {
    if (this.failReads) throw new Error("read blocked");
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.failWrites) throw new Error("write blocked");
    this.values.set(key, value);
  }
  removeItem(key: string) { this.values.delete(key); }
}

describe("local storage safety", () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { localStorage: storage }
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, "window");
  });

  it("loads a valid stored state normally", () => {
    saveState(emptyState);
    const loaded = loadInitialState();
    expect(loaded.invalidStoredState).toBe(false);
    expect(loaded.state.holdings).toEqual([]);
  });

  it("migrates legacy stored state without allocation targets", () => {
    storage.setItem("portfoliopilot:v1", JSON.stringify({
      holdings: [],
      etfCompositions: [],
      journal: [],
      activities: [],
      snapshots: [],
      usdTwd: 31.8,
      dataMode: "personal"
    }));

    const loaded = loadInitialState();
    expect(loaded.invalidStoredState).toBe(false);
    expect(loaded.state.allocationTargets).toEqual([]);
  });

  it("preserves invalid raw data before returning an empty safe state", () => {
    storage.setItem("portfoliopilot:v1", "{not valid json");
    const loaded = loadInitialState();

    expect(loaded.invalidStoredState).toBe(true);
    expect(loaded.recoveryPreserved).toBe(true);
    expect(getRecoveryBackupRaw()).toBe("{not valid json");
    expect(loaded.state.holdings).toEqual([]);
  });

  it("blocks safe-write assumptions when browser storage cannot be read", () => {
    storage.failReads = true;
    const loaded = loadInitialState();

    expect(loaded.invalidStoredState).toBe(true);
    expect(loaded.recoveryPreserved).toBe(false);
  });

  it("reports when invalid data cannot be copied to recovery storage", () => {
    storage.setItem("portfoliopilot:v1", "{broken");
    storage.failWrites = true;
    const loaded = loadInitialState();

    expect(loaded.invalidStoredState).toBe(true);
    expect(loaded.recoveryPreserved).toBe(false);
  });
  it.each(["null", "[]", "{}", "42", "", '{"holdings":[],"activities":{}}', '{"holdings":[],"snapshots":null}', '{"holdings":[],"usdTwd":null}', '{"holdings":[],"futureField":[1]}'])("preserves malformed stored data rather than defaulting it: %s", raw => {
    storage.setItem("portfoliopilot:v1", raw);
    const loaded = loadInitialState();
    expect(loaded.invalidStoredState).toBe(true);
    expect(loaded.recoveryPreserved).toBe(true);
    expect(getRecoveryBackupRaw()).toBe(raw);
    expect(storage.getItem("portfoliopilot:v1")).toBe(raw);
  });

  it("does not claim a second distinct corrupt state was preserved in an occupied recovery slot", () => {
    storage.setItem("portfoliopilot:v1", "{first");
    expect(loadInitialState().recoveryPreserved).toBe(true);
    storage.setItem("portfoliopilot:v1", "{second");
    expect(loadInitialState()).toMatchObject({invalidStoredState:true,recoveryPreserved:false});
    expect(getRecoveryBackupRaw()).toBe("{first");
    expect(storage.getItem("portfoliopilot:v1")).toBe("{second");
  });

  it("preserves the current portfolio before a destructive replacement", () => {
    const previous = {...emptyState, usdTwd: 32};
    saveState(previous);
    preserveBeforeReplacement(previous);
    saveState(emptyState);
    expect(getBeforeReplacementState()).toEqual(previous);
    expect(loadInitialState().state).toEqual(emptyState);
  });

  it("rejects replacement when a different tab has changed the stored portfolio", () => {
    saveState({...emptyState, usdTwd: 33});
    expect(()=>preserveBeforeReplacement(emptyState)).toThrow();
    expect(getBeforeReplacementState()).toBeNull();
    expect(loadInitialState().state.usdTwd).toBe(33);
  });

  it("rejects replacement when storage quota prevents a checkpoint", () => {
    saveState(emptyState);
    storage.failWrites = true;
    expect(()=>preserveBeforeReplacement(emptyState)).toThrow();
    expect(loadInitialState().state).toEqual(emptyState);
  });

  it("allows restoring over damaged data only if that exact payload is preserved", () => {
    saveState({...emptyState, usdTwd: 32});
    preserveBeforeReplacement({...emptyState, usdTwd: 32});
    storage.setItem("portfoliopilot:v1", "{damaged");
    expect(()=>preserveBeforeReplacement(emptyState)).toThrow();
    expect(loadInitialState().recoveryPreserved).toBe(true);
    expect(()=>preserveBeforeReplacement(emptyState)).not.toThrow();
    expect(getBeforeReplacementState()?.usdTwd).toBe(32);
    expect(getCurrentStoredRaw()).toBe("{damaged");
  });

  it("does not allow a different corrupt payload to replace an occupied recovery slot", () => {
    storage.setItem("portfoliopilot:v1", "{first");
    loadInitialState();
    storage.setItem("portfoliopilot:v1", "{second");
    expect(()=>preserveBeforeReplacement(emptyState)).toThrow();
    expect(getCurrentStoredRaw()).toBe("{second");
    expect(getRecoveryBackupRaw()).toBe("{first");
  });

});

describe("optimistic web storage guard",()=>{
 let storage:MemoryStorage;
 beforeEach(()=>{storage=new MemoryStorage();Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:storage}});});
 afterEach(()=>{Reflect.deleteProperty(globalThis,"window");});
 it("refuses stale writes",()=>{saveState(emptyState);const raw=loadInitialState().raw;saveState({...emptyState,usdTwd:33});expect(()=>saveStateIfUnchanged({...emptyState,usdTwd:34},raw)).toThrow(StalePortfolioError);expect(loadInitialState().state.usdTwd).toBe(33);});
 it("allows consecutive edits with the new baseline",()=>{const raw=saveStateIfUnchanged(emptyState,null);const next=saveStateIfUnchanged({...emptyState,usdTwd:33},raw);expect(next).toBe(getCurrentStoredRaw());expect(()=>saveStateIfUnchanged({...emptyState,usdTwd:34},next)).not.toThrow();});
 it("rejects unreadable baseline",()=>{expect(()=>saveStateIfUnchanged(emptyState,undefined)).toThrow();expect(getCurrentStoredRaw()).toBeNull();});
 it("detects deletion",()=>{saveState(emptyState);const raw=getCurrentStoredRaw();storage.removeItem("portfoliopilot:v1");expect(()=>saveStateIfUnchanged(emptyState,raw)).toThrow(StalePortfolioError);});
 it("accepts exact legacy raw",()=>{const raw='{"holdings":[]}';storage.setItem("portfoliopilot:v1",raw);expect(saveStateIfUnchanged(loadInitialState().state,raw)).toBe(getCurrentStoredRaw());});
});
