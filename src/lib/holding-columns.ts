export const HOLDING_COLUMNS_KEY="portfoliopilot:holding-columns:v1";
export const HOLDING_COLUMNS=[["prices","均價／現價"],["gain","損益金額"],["return","報酬率"],["weight","資產占比"]] as const;
export type HoldingColumn=typeof HOLDING_COLUMNS[number][0];
export const DEFAULT_HOLDING_COLUMNS=HOLDING_COLUMNS.map(x=>x[0]);
export function parseHoldingColumns(raw:unknown):HoldingColumn[]{return Array.isArray(raw)?DEFAULT_HOLDING_COLUMNS.filter(x=>raw.includes(x)):[...DEFAULT_HOLDING_COLUMNS];}
