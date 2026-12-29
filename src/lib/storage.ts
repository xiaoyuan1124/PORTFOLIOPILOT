import { emptyState } from "./demo-data";
import type { AppState } from "./types";
import { appStateSchema } from "./schema";

export const PORTFOLIO_STORAGE_KEY = "portfoliopilot:v1";
const KEY = PORTFOLIO_STORAGE_KEY;
const RECOVERY_KEY = "portfoliopilot:recovery:v1";
const CHECKPOINT_KEY = "portfoliopilot:before-replace:v1";

export type InitialStateLoad = {
  state: AppState;
  invalidStoredState: boolean;
  recoveryPreserved: boolean;
  raw?: string | null;
};

function migrateLegacyState(value: unknown): AppState {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Stored portfolio must be an object.");
  }
  const record = value as Record<string, unknown>;
  // A valid legacy portfolio always has a holdings array. Only missing
  // legacy fields may be defaulted; present malformed fields are rejected.
  if (!Array.isArray(record.holdings)) throw new Error("Stored holdings are missing or malformed.");
  const allowed = new Set(["holdings", "etfCompositions", "watchlist", "strategyLab", "personalStrategy", "personalStrategyRevisions", "personalTradePlans", "journal", "activities", "snapshots", "allocationTargets", "usdTwd", "dataMode"]);
  if (Object.keys(record).some(key => !allowed.has(key))) {
    throw new Error("Unrecognized stored portfolio fields; preserve the original before migration.");
  }
  return appStateSchema.parse({
    holdings: record.holdings === undefined ? [] : record.holdings,
    etfCompositions: record.etfCompositions === undefined ? [] : record.etfCompositions,
    watchlist: record.watchlist === undefined ? [] : record.watchlist,
    ...(record.strategyLab !== undefined ? { strategyLab: record.strategyLab } : {}),
    ...(record.personalStrategy !== undefined ? { personalStrategy: record.personalStrategy } : {}),
    ...(record.personalStrategyRevisions !== undefined ? { personalStrategyRevisions: record.personalStrategyRevisions } : {}),
    ...(record.personalTradePlans !== undefined ? { personalTradePlans: record.personalTradePlans } : {}),
    journal: record.journal === undefined ? [] : record.journal,
    activities: record.activities === undefined ? [] : record.activities,
    snapshots: record.snapshots === undefined ? [] : record.snapshots,
    allocationTargets: record.allocationTargets === undefined ? [] : record.allocationTargets,
    usdTwd: record.usdTwd === undefined ? 31.8 : record.usdTwd,
    dataMode: record.dataMode === undefined ? "personal" : record.dataMode
  });
}

export function parseStoredStateRaw(raw: string): AppState {
  return migrateLegacyState(JSON.parse(raw));
}

export function serializeStoredState(state: AppState) {
  return JSON.stringify(appStateSchema.parse(state));
}

export function preserveRecoveryBackupRaw(raw: string) {
  if (typeof window === "undefined") return false;
  try {
    const existing = window.localStorage.getItem(RECOVERY_KEY);
    if (existing !== null) return existing === raw;
    window.localStorage.setItem(RECOVERY_KEY, raw);
    return window.localStorage.getItem(RECOVERY_KEY) === raw;
  } catch {
    return false;
  }
}

export function loadInitialState(): InitialStateLoad {
  if (typeof window === "undefined") {
    return { state: emptyState, invalidStoredState: false, recoveryPreserved: false };
  }

  let raw: string | null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return { state: emptyState, invalidStoredState: true, recoveryPreserved: false };
  }

  if (raw === null) {
    return { state: emptyState, invalidStoredState: false, recoveryPreserved: false, raw };
  }

  try {
    return {
      raw,
      state: parseStoredStateRaw(raw),
      invalidStoredState: false,
      recoveryPreserved: window.localStorage.getItem(RECOVERY_KEY) !== null
    };
  } catch {
    return {
      state: emptyState,
      invalidStoredState: true,
      raw,
      recoveryPreserved: preserveRecoveryBackupRaw(raw)
    };
  }
}

export function getInitialState(): AppState {
  return loadInitialState().state;
}

export function saveState(state: AppState) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, serializeStoredState(state));
}

export function getRecoveryBackupRaw() {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(RECOVERY_KEY);
  } catch {
    return null;
  }
}

export function clearRecoveryBackup() {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.removeItem(RECOVERY_KEY);
    return true;
  } catch {
    return false;
  }
}

export function resetState() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(KEY);
}

// Before a destructive replacement, save the currently persisted portfolio
// to a separate local slot. Reject stale tabs and failed/quota-limited writes.
export function preserveBeforeReplacement(expected: AppState): void {
  if (typeof window === "undefined") throw new Error("本機儲存不可用");
  const storage = window.localStorage;
  const raw = storage.getItem(KEY);
  if (raw === null) throw new Error("找不到目前儲存資料，請重新整理後再試。");
  let persisted: AppState;
  try {
    persisted = parseStoredStateRaw(raw);
  } catch {
    // A corrupt current payload can be replaced only when its exact bytes
    // are already safe in the recovery slot. Keep any valid checkpoint.
    if (storage.getItem(RECOVERY_KEY) === raw) return;
    throw new Error("目前損毀資料尚未安全備份，已取消覆蓋。");
  }
  if (serializeStoredState(persisted) !== serializeStoredState(expected)) {
    throw new Error("本機資料已變更，請重新整理後再執行覆蓋。");
  }
  storage.setItem(CHECKPOINT_KEY, raw);
  if (storage.getItem(CHECKPOINT_KEY) !== raw) throw new Error("無法驗證覆蓋前備份，已取消操作。");
}
export function getBeforeReplacementState(): AppState | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(CHECKPOINT_KEY);
  return raw === null ? null : parseStoredStateRaw(raw);
}

// Read without normalizing or discarding a damaged portfolio.
export function getCurrentStoredRaw(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(KEY);
}

export class StalePortfolioError extends Error {
 constructor(){super("另一個分頁已變更本機投資資料，請重新整理後再操作。");this.name="StalePortfolioError";}
}
// Optimistic comparison, not an atomic cross-process lock.
export function saveStateIfUnchanged(state:AppState,expected:string|null|undefined):string{
 if(typeof window==="undefined"||expected===undefined)throw Error("無法確認本機資料版本");
 const store=window.localStorage;
 const serialized=serializeStoredState(state);
 if(store.getItem(KEY)!==expected)throw new StalePortfolioError();
 if(serialized!==expected)store.setItem(KEY,serialized);
 if(store.getItem(KEY)!==serialized)throw new StalePortfolioError();
 return serialized;
}
