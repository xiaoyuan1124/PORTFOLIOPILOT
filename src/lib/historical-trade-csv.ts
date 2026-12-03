import Papa from "papaparse";
import type { AppState, Market } from "./types";
import { recordHistoricalTrade, type HistoricalTradeInput } from "./historical-trade";
import {accountName} from "./local-data";

const PORTFOLIOPILOT_AUDIT_HEADER = "portfoliopilotaudit";

const HEADER_ALIASES = {
  date: ["date", "tradedate", "transactiondate", "日期", "成交日期", "交易日期", "委託日期"],
  type: ["type", "side", "action", "買賣", "買賣別", "交易別", "交易類別", "成交類別"],
  market: ["market", "venue", "exchange", "市場", "市場別", "交易市場"],
  currency: ["currency", "ccy", "幣別", "交易幣別"],
  symbol: ["symbol", "ticker", "code", "代號", "股票代號", "證券代號", "商品代號", "標的代號"],
  quantity: ["quantity", "qty", "shares", "數量", "股數", "成交股數", "成交數量"],
  price: ["price", "executionprice", "成交價", "成交價格", "價格"],
  fee: ["fee", "commission", "手續費", "交易手續費", "成交手續費"],
  tax: ["tax", "transactiontax", "交易稅", "證交稅", "成交稅", "其他稅費"],
  fxRate: ["fxrate", "usd/twd", "usdtwd", "匯率", "成交匯率", "換匯匯率"],
  account: ["account", "accountno", "帳戶", "帳號", "證券帳號", "交易帳號", "券商帳戶"],
  tradeId: ["tradeid", "transactionid", "dealid", "成交序號", "成交編號", "交易序號", "交易編號"]
} as const;

type CanonicalField = keyof typeof HEADER_ALIASES;

function normalizeHeader(value: string) {
  return value
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_\-／/()（）［］\[\]：:.]/g, "");
}

const aliasMap = new Map<string, CanonicalField>();
for (const [field, aliases] of Object.entries(HEADER_ALIASES) as Array<[CanonicalField, readonly string[]]>) {
  for (const alias of aliases) aliasMap.set(normalizeHeader(alias), field);
}

function canonicalHeader(header: string) {
  return aliasMap.get(normalizeHeader(header)) ?? null;
}

function rowValue(row: Record<string, unknown>, headerByField: Map<CanonicalField, string>, field: CanonicalField) {
  const header = headerByField.get(field);
  return header ? row[header] : undefined;
}

function requiredHeader(headerByField: Map<CanonicalField, string>, field: CanonicalField, label: string) {
  if (!headerByField.has(field)) {
    throw new Error(`歷史成交 CSV 缺少「${label}」欄位。`);
  }
}

function rawText(value: unknown) {
  return String(value ?? "").trim();
}

function parseNumber(value: unknown, label: string, rowNumber: number, allowZero: boolean) {
  const token = rawText(value).replace(/^(?:NT\$|TWD\$?|USD\$?|US\$|\$)/i, "").trim();
  if (token && !/^(?:\d+|\d{1,3}(?:[,，]\d{3})+)(?:\.\d+)?$/.test(token)) throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的「${label}」數字格式無效。`);
  const raw = token.replace(/[,，]/g, "");
  if (!raw) {
    throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的「${label}」不可空白。`);
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || (allowZero ? parsed < 0 : parsed <= 0)) {
    throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的「${label}」必須是${allowZero ? "大於或等於 0" : "大於 0"}的數字。`);
  }
  return parsed;
}

function normalizeSymbol(value: unknown, rowNumber: number) {
  const symbol = rawText(value)
    .replace(/^'+/, "")
    .toUpperCase();
  if (!symbol || !/^[0-9A-Z.-]+$/.test(symbol)) {
    throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的證券代號無法辨識：${symbol || "空白"}。`);
  }
  return symbol;
}

function validDateParts(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

function dateKey(year: number, month: number, day: number, rowNumber: number) {
  if (!validDateParts(year, month, day)) {
    throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的日期不存在。`);
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeTradeDate(value: unknown, rowNumber: number) {
  const normalized = rawText(value)
    .replace(/年/g, "/")
    .replace(/月/g, "/")
    .replace(/日/g, "")
    .trim();
  const raw = normalized.split(/[ T]/)[0] ?? "";

  const compact = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) {
    return dateKey(Number(compact[1]), Number(compact[2]), Number(compact[3]), rowNumber);
  }

  const rocCompact = raw.match(/^(\d{3})(\d{2})(\d{2})$/);
  if (rocCompact) {
    return dateKey(Number(rocCompact[1]) + 1911, Number(rocCompact[2]), Number(rocCompact[3]), rowNumber);
  }

  const separated = raw.match(/^(\d{2,4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
  if (!separated) {
    throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的日期無法辨識：${normalized || "空白"}。`);
  }

  const yearToken = separated[1];
  let year = Number(yearToken);
  const month = Number(separated[2]);
  const day = Number(separated[3]);
  if (yearToken.length <= 3) year += 1911;
  return dateKey(year, month, day, rowNumber);
}

function normalizeTradeType(value: unknown, rowNumber: number): "buy" | "sell" {
  const normalized = rawText(value)
    .toLowerCase()
    .replace(/[\s_\-／/()（）]/g, "");

  const buys = new Set(["buy", "b", "買", "買進", "買入", "現股買進", "現股買入", "定期定額買進"]);
  const sells = new Set(["sell", "s", "賣", "賣出", "賣掉", "現股賣出"]);
  if (buys.has(normalized)) return "buy";
  if (sells.has(normalized)) return "sell";
  throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的買賣別無法辨識：${rawText(value) || "空白"}。`);
}

function normalizeMarketToken(value: unknown, rowNumber: number): Market | null {
  const raw = rawText(value);
  if (!raw) return null;
  const normalized = raw.toLowerCase().replace(/[\s_\-／/()（）]/g, "");
  if (["tw", "taiwan", "台股", "台灣", "twse", "tpex", "tse", "otc", "上市", "上櫃"].includes(normalized)) return "TW";
  if (["us", "usa", "美股", "美國", "nasdaq", "nyse", "amex"].includes(normalized)) return "US";
  throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的市場無法辨識：${raw}。`);
}

function normalizeCurrencyMarket(value: unknown, rowNumber: number): Market | null {
  const raw = rawText(value);
  if (!raw) return null;
  const normalized = raw.toUpperCase().replace(/[\s_\-]/g, "");
  if (["TWD", "NTD", "NT"].includes(normalized)) return "TW";
  if (["USD", "US"].includes(normalized)) return "US";
  throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的幣別無法辨識：${raw}。`);
}

function resolveMarket(
  row: Record<string, unknown>,
  headerByField: Map<CanonicalField, string>,
  fallbackMarket: Market | null,
  rowNumber: number
) {
  const market = normalizeMarketToken(rowValue(row, headerByField, "market"), rowNumber);
  const currencyMarket = normalizeCurrencyMarket(rowValue(row, headerByField, "currency"), rowNumber);
  if (market && currencyMarket && market !== currencyMarket) {
    throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的市場與幣別互相矛盾。`);
  }
  const resolved = market ?? currencyMarket ?? fallbackMarket;
  if (!resolved) {
    throw new Error(`歷史成交 CSV 第 ${rowNumber} 列缺少可確認的市場；請在 CSV 提供市場／幣別，或先選擇預設市場。`);
  }
  return resolved;
}

function normalizeSourceFileName(value?: string) {
  const raw = (value ?? "").trim().replace(/\0/g, "");
  if (!raw) return "";
  const fileName = raw.replace(/\\/g, "/").split("/").at(-1)?.trim() ?? "";
  if (!fileName) return "";
  if (fileName.length > 240) {
    throw new Error("歷史成交 CSV 檔名過長，請將檔名縮短至 240 個字元以內。");
  }
  return fileName;
}

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

export function historicalTradeCsvTemplate() {
  return Papa.unparse([
    {
      date: "2026-09-29",
      type: "buy",
      market: "TW",
      symbol: "2330",
      quantity: 10,
      price: 1000,
      fee: 20,
      tax: 0,
      fxRate: 1,
      account: "台股證券",
      tradeId: "optional-001"
    },
    {
      date: "2026-09-28",
      type: "sell",
      market: "US",
      symbol: "QQQM",
      quantity: 2,
      price: 250,
      fee: 1,
      tax: 0,
      fxRate: 31.5,
      account: "美股券商",
      tradeId: "optional-002"
    }
  ]);
}

export function parseHistoricalTradeCsv(
  text: string,
  fallbackAccount: string,
  fallbackMarket: Market | null,
  sourceFileName = ""
): HistoricalTradeInput[] {
  const accountFallback = fallbackAccount.trim();
  const importFileName = normalizeSourceFileName(sourceFileName);

  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim().replace(/^\uFEFF/, "")
  });

  if (parsed.errors.length) {
    throw new Error(`歷史成交 CSV 解析失敗：${parsed.errors[0]?.message ?? "格式錯誤"}`);
  }

  const headers = parsed.meta.fields ?? [];
  const rawHeaders=Papa.parse<string[]>(text,{preview:1,skipEmptyLines:true}).data[0]??[];
  const normalizedHeaders=rawHeaders.map(normalizeHeader);
  if(new Set(normalizedHeaders).size!==normalizedHeaders.length)throw Error("歷史成交 CSV 有重複欄位，請保留唯一欄位。");
  if (headers.some((header) => normalizeHeader(header) === PORTFOLIOPILOT_AUDIT_HEADER)) {
    throw new Error("這是 PortfolioPilot 稽核匯出 CSV，不可重新匯入歷史交易。請使用原券商成交檔或 JSON 備份。");
  }

  const headerByField = new Map<CanonicalField, string>();
  for (const header of headers) {
    const field = canonicalHeader(header);
    if (field && headerByField.has(field)) throw new Error(`歷史成交 CSV 有重複的「${field}」欄位，請保留唯一欄位。`);
    if (field) headerByField.set(field, header);
  }

  requiredHeader(headerByField, "date", "成交日期");
  requiredHeader(headerByField, "type", "買賣別");
  requiredHeader(headerByField, "symbol", "證券代號");
  requiredHeader(headerByField, "quantity", "成交股數");
  requiredHeader(headerByField, "price", "成交價");
  requiredHeader(headerByField, "fee", "手續費");
  requiredHeader(headerByField, "tax", "交易稅");

  if (!parsed.data.length) {
    throw new Error("歷史成交 CSV 沒有可匯入的資料列。");
  }

  const occurrenceByContent = new Map<string, number>();
  const seenTradeIds = new Set<string>();

  const inputs = parsed.data.map((row, index) => {
    const rowNumber = index + 2;
    const date = normalizeTradeDate(rowValue(row, headerByField, "date"), rowNumber);
    const type = normalizeTradeType(rowValue(row, headerByField, "type"), rowNumber);
    const market = resolveMarket(row, headerByField, fallbackMarket, rowNumber);
    const symbol = normalizeSymbol(rowValue(row, headerByField, "symbol"), rowNumber);
    const quantity = parseNumber(rowValue(row, headerByField, "quantity"), "成交股數", rowNumber, false);
    if(market==="TW"&&!Number.isSafeInteger(quantity))throw Error(`歷史成交 CSV 第 ${rowNumber} 列台股成交股數必須為正整數（非張數）。`);
    const price = parseNumber(rowValue(row, headerByField, "price"), "成交價", rowNumber, false);
    const fee = parseNumber(rowValue(row, headerByField, "fee"), "手續費", rowNumber, true);
    const tax = parseNumber(rowValue(row, headerByField, "tax"), "交易稅", rowNumber, true);
    const account = rawText(rowValue(row, headerByField, "account")) || accountFallback;
    if (!account) {
      throw new Error(`歷史成交 CSV 第 ${rowNumber} 列沒有帳戶；請在 CSV 提供帳戶欄，或先填寫預設帳戶。`);
    }
    const fxRate = market === "TW"
      ? 1
      : parseNumber(rowValue(row, headerByField, "fxRate"), "交易當日 USD/TWD 匯率", rowNumber, false);
    const tradeId = rawText(rowValue(row, headerByField, "tradeId"));

    let importFingerprint: string;
    if (tradeId) {
      const tradeIdKey = `${market}|${account.toLowerCase()}|${tradeId.toLowerCase()}`;
      if (seenTradeIds.has(tradeIdKey)) {
        throw new Error(`歷史成交 CSV 第 ${rowNumber} 列的成交序號重複：${tradeId}。`);
      }
      seenTradeIds.add(tradeIdKey);
      importFingerprint = `csv-id-${stableHash(tradeIdKey)}`;
    } else {
      const contentKey = [
        date,
        type,
        market,
        symbol,
        account.toLowerCase(),
        quantity,
        price,
        fee,
        tax,
        fxRate
      ].join("|");
      const occurrence = (occurrenceByContent.get(contentKey) ?? 0) + 1;
      occurrenceByContent.set(contentKey, occurrence);
      importFingerprint = `csv-row-${stableHash(contentKey)}-${occurrence}`;
    }

    return {
      id: `historical-${importFingerprint}`,
      date,
      type,
      market,
      symbol,
      account,
      quantity,
      price,
      fee,
      tax,
      fxRate,
      note: "",
      importFingerprint
    };
  });

  const batchKey = inputs
    .map((input) => input.importFingerprint)
    .join("|");
  const importBatchId = `csv-batch-${stableHash(batchKey)}`;

  return inputs.map((input) => ({
    ...input,
    importBatchId,
    ...(importFileName ? { importFileName } : {})
  }));
}

export interface HistoricalTradeCsvPreviewRow {
  date: string;
  type: "buy" | "sell";
  market: Market;
  symbol: string;
  account: string;
  quantity: number;
  price: number;
  fee: number;
  tax: number;
  fxRate: number;
}

export interface HistoricalTradeCsvPreview {
  importBatchId: string;
  sourceFileName?: string;
  importedCount: number;
  buyCount: number;
  sellCount: number;
  twCount: number;
  usCount: number;
  firstDate: string;
  lastDate: string;
  accounts: string[];
  feesTwd: number;
  taxesTwd: number;
  sampleRows: HistoricalTradeCsvPreviewRow[];
  positionRows: {market:Market;symbol:string;account:string;netQuantity:number;currentQuantity:number;buyQuantity:number;sellQuantity:number}[];
}

// Match across legacy, manual, managed and imported trade sources. Fees and FX
// can differ between statements; that is not sufficient evidence of a new fill.
// Distinct explicit broker IDs may legitimately identify otherwise equal fills.
function coreTradeKey(date:string,type:string,market:Market,symbol:string,account:string,quantity:number,price:number){
  return JSON.stringify([date,type,market,symbol.trim().toUpperCase(),accountName(account).toLowerCase(),quantity,price]);
}
function validateHistoricalTradeInputs(state: AppState, inputs: HistoricalTradeInput[]) {
  const existingByCore = new Map<string,typeof state.activities>();
  for (const activity of state.activities) {
    if(activity.type!=="buy"&&activity.type!=="sell")continue;
    const market=activity.historicalTrade?.market??(activity.currency==="USD"?"US":"TW");
    const key=coreTradeKey(activity.date,activity.type,market,activity.symbol,accountName(activity.account),activity.quantity,activity.price);
    const previous=existingByCore.get(key)??[];
    previous.push(activity);existingByCore.set(key,previous);
  }
  for(const input of inputs){
    const key=coreTradeKey(input.date,input.type,input.market,input.symbol,input.account,input.quantity,input.price);
    for(const existing of existingByCore.get(key)??[]){
      const prior=existing.historicalTrade?.importFingerprint;
      if(prior&&prior===input.importFingerprint)throw Error("這筆 CSV 歷史交易已經匯入過，為避免重複計入已停止匯入。");
      if(prior?.startsWith("csv-id-")&&input.importFingerprint?.startsWith("csv-id-")&&prior!==input.importFingerprint)continue;
      throw Error(`疑似重複成交：${input.date} ${input.symbol} ${input.type==="buy"?"買進":"賣出"} ${input.quantity} 股 @ ${input.price}（${input.account}）。與既有交易內容重疊，請核對券商成交序號，整批未匯入。`);
    }
  }
  let next = state;
  for (const input of inputs) {
    next = recordHistoricalTrade(next, input);
  }
  return next;
}

export function previewHistoricalTradeCsv(
  state: AppState,
  text: string,
  fallbackAccount: string,
  fallbackMarket: Market | null,
  sourceFileName = ""
): HistoricalTradeCsvPreview {
  const inputs = parseHistoricalTradeCsv(text, fallbackAccount, fallbackMarket, sourceFileName);

  // Run the exact engine against an immutable candidate state so duplicate
  // fingerprints, historical-date rules and every V0.65 invariant are checked
  // before the UI offers a commit action.
  validateHistoricalTradeInputs(state, inputs);

  const sortedDates = inputs.map((input) => input.date).sort();
  const accounts = [...new Set(inputs.map((input) => input.account))].sort((a, b) => a.localeCompare(b, "zh-Hant"));
  const feesTwd = inputs.reduce(
    (sum, input) => sum + input.fee * (input.market === "TW" ? 1 : input.fxRate),
    0
  );
  const taxesTwd = inputs.reduce(
    (sum, input) => sum + input.tax * (input.market === "TW" ? 1 : input.fxRate),
    0
  );

  const positions=new Map<string,HistoricalTradeCsvPreview["positionRows"][number]>();
  for(const input of inputs){
    const key=JSON.stringify([input.market,input.symbol,accountName(input.account).toLowerCase()]);
    const row=positions.get(key)??{market:input.market,symbol:input.symbol,account:input.account,netQuantity:0,buyQuantity:0,sellQuantity:0,currentQuantity:state.holdings.filter(h=>h.type!=="cash"&&h.market===input.market&&h.symbol.trim().toUpperCase()===input.symbol&&accountName(h.account).toLowerCase()===accountName(input.account).toLowerCase()).reduce((sum,h)=>sum+h.quantity,0)};
    if(input.type==="buy")row.buyQuantity+=input.quantity;else row.sellQuantity+=input.quantity;
    row.netQuantity=row.buyQuantity-row.sellQuantity;positions.set(key,row);
  }
  return {
    positionRows:[...positions.values()],
    importBatchId: inputs[0]?.importBatchId ?? "",
    ...(inputs[0]?.importFileName ? { sourceFileName: inputs[0].importFileName } : {}),
    importedCount: inputs.length,
    buyCount: inputs.filter((input) => input.type === "buy").length,
    sellCount: inputs.filter((input) => input.type === "sell").length,
    twCount: inputs.filter((input) => input.market === "TW").length,
    usCount: inputs.filter((input) => input.market === "US").length,
    firstDate: sortedDates[0] ?? "",
    lastDate: sortedDates.at(-1) ?? "",
    accounts,
    feesTwd,
    taxesTwd,
    sampleRows: inputs.slice(0, 8).map((input) => ({
      date: input.date,
      type: input.type,
      market: input.market,
      symbol: input.symbol,
      account: input.account,
      quantity: input.quantity,
      price: input.price,
      fee: input.fee,
      tax: input.tax,
      fxRate: input.fxRate
    }))
  };
}

export function importHistoricalTradeCsv(
  state: AppState,
  text: string,
  fallbackAccount: string,
  fallbackMarket: Market | null,
  sourceFileName = ""
) {
  const inputs = parseHistoricalTradeCsv(text, fallbackAccount, fallbackMarket, sourceFileName);
  const next = validateHistoricalTradeInputs(state, inputs);
  return {
    state: next,
    importedCount: inputs.length,
    importBatchId: inputs[0]?.importBatchId ?? "",
    ...(inputs[0]?.importFileName ? { sourceFileName: inputs[0].importFileName } : {})
  };
}

export interface HistoricalTradeCsvBatchSummary {
  importBatchId: string;
  remainingCount: number;
  buyCount: number;
  sellCount: number;
  twCount: number;
  usCount: number;
  firstDate: string;
  lastDate: string;
  accounts: string[];
  sourceFileNames: string[];
  feesTwd: number;
  taxesTwd: number;
}

export function historicalTradeCsvBatches(state: AppState): HistoricalTradeCsvBatchSummary[] {
  const order: string[] = [];
  const grouped = new Map<string, typeof state.activities>();

  for (let index = state.activities.length - 1; index >= 0; index -= 1) {
    const activity = state.activities[index];
    const trade = activity?.historicalTrade;
    const importBatchId =
      trade?.importSource === "csv" && trade.importBatchId
        ? trade.importBatchId
        : "";
    if (!importBatchId || !activity) continue;

    if (!grouped.has(importBatchId)) {
      grouped.set(importBatchId, []);
      order.push(importBatchId);
    }
    grouped.get(importBatchId)!.push(activity);
  }

  return order.map((importBatchId) => {
    const activities = grouped.get(importBatchId) ?? [];
    const dates = activities.map((activity) => activity.date).sort();
    const accounts = [...new Set(
      activities.map((activity) => activity.account?.trim() || "預設帳戶")
    )].sort((a, b) => a.localeCompare(b, "zh-Hant"));
    const sourceFileNames = [...new Set(
      activities
        .map((activity) => activity.historicalTrade?.importFileName?.trim())
        .filter((value): value is string => Boolean(value))
    )].sort((a, b) => a.localeCompare(b, "zh-Hant"));

    return {
      importBatchId,
      remainingCount: activities.length,
      buyCount: activities.filter((activity) => activity.type === "buy").length,
      sellCount: activities.filter((activity) => activity.type === "sell").length,
      twCount: activities.filter((activity) => activity.historicalTrade?.market === "TW").length,
      usCount: activities.filter((activity) => activity.historicalTrade?.market === "US").length,
      firstDate: dates[0] ?? "",
      lastDate: dates.at(-1) ?? "",
      accounts,
      sourceFileNames,
      feesTwd: activities.reduce(
        (sum, activity) =>
          sum +
          (activity.historicalTrade?.fee ?? 0) *
            (activity.currency === "USD" ? activity.fxRate : 1),
        0
      ),
      taxesTwd: activities.reduce(
        (sum, activity) =>
          sum +
          (activity.historicalTrade?.tax ?? 0) *
            (activity.currency === "USD" ? activity.fxRate : 1),
        0
      )
    };
  });
}

export function latestHistoricalTradeCsvBatch(state: AppState): HistoricalTradeCsvBatchSummary | null {
  return historicalTradeCsvBatches(state)[0] ?? null;
}

export function historicalTradeCsvBatchToCsv(state: AppState, importBatchId: string) {
  const batchId = importBatchId.trim();
  if (!batchId) {
    throw new Error("找不到可匯出的歷史成交 CSV 批次。");
  }

  const activities = state.activities.filter(
    (activity) =>
      activity.historicalTrade?.importSource === "csv" &&
      activity.historicalTrade.importBatchId === batchId
  );

  if (!activities.length) {
    throw new Error("這個歷史成交 CSV 批次已不存在，無法匯出稽核檔。");
  }

  return Papa.unparse(activities.map((activity) => ({
    portfolioPilotAudit: "V0.71",
    sourceFileName: activity.historicalTrade?.importFileName ?? "",
    importBatchId: batchId,
    importFingerprint: activity.historicalTrade?.importFingerprint ?? "",
    date: activity.date,
    type: activity.type,
    market: activity.historicalTrade?.market ?? (activity.currency === "TWD" ? "TW" : "US"),
    currency: activity.currency,
    symbol: activity.symbol,
    quantity: activity.quantity,
    price: activity.price,
    fee: activity.historicalTrade?.fee ?? 0,
    tax: activity.historicalTrade?.tax ?? 0,
    fxRate: activity.fxRate,
    amount: activity.amount,
    account: activity.account?.trim() || "預設帳戶",
    note: activity.note
  })));
}

export function undoHistoricalTradeCsvBatch(state: AppState, importBatchId: string): AppState {
  const batchId = importBatchId.trim();
  if (!batchId) {
    throw new Error("找不到可撤銷的歷史成交 CSV 批次。");
  }

  const removableIds = new Set(
    state.activities
      .filter(
        (activity) =>
          activity.historicalTrade?.importSource === "csv" &&
          activity.historicalTrade.importBatchId === batchId
      )
      .map((activity) => activity.id)
  );

  if (!removableIds.size) {
    throw new Error("這個歷史成交 CSV 批次已不存在，請重新整理後再試。");
  }

  return {
    ...state,
    activities: state.activities.filter((activity) => !removableIds.has(activity.id))
  };
}
