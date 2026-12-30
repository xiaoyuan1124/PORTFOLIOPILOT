import type { TwPriceHistoryPoint } from "./price-history-data";
import type { BenchmarkSeries } from "./benchmark";

function addMonths(date: string, delta: number) {
  const match = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return date;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const firstOfTarget = new Date(Date.UTC(year, monthIndex + delta, 1));
  const targetYear = firstOfTarget.getUTCFullYear();
  const targetMonth = firstOfTarget.getUTCMonth();
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDay);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

function validDate(date:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return false;
  const time=Date.parse(date+"T00:00:00Z");
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===date;
}

function inspectHistory(points:TwPriceHistoryPoint[]){
  const byDate=new Map<string,number>(),conflicts=new Set<string>();
  let invalidObservationCount=0;
  for(const [date,close] of points){
    if(!validDate(date)||!Number.isFinite(close)||close<=0){invalidObservationCount++;continue;}
    if(byDate.has(date)&&byDate.get(date)!==close)conflicts.add(date);
    else byDate.set(date,close);
  }
  const rows=[...byDate.entries()].filter(([date])=>!conflicts.has(date)).sort(([a],[b])=>a.localeCompare(b)) as TwPriceHistoryPoint[];
  // Adjacent observed raw closes (not necessarily consecutive sessions):
  // a >30% gap is a reason to withhold crossing metrics, not an inferred split.
  const extremeGapDates=rows.flatMap(([date,close],i)=>i>0&&Math.abs(close/rows[i-1]![1]-1)>0.3?[date]:[]);
  return {rows,conflictingDates:[...conflicts].sort(),invalidObservationCount,extremeGapDates};
}
function normalize(points: TwPriceHistoryPoint[]) {
  return inspectHistory(points).rows;
}

function startPointForTarget(points: TwPriceHistoryPoint[], targetDate: string, endDate: string) {
  return points.find(([date]) => date >= targetDate && date < endDate) ?? null;
}

export function trailingPriceReturn(points: TwPriceHistoryPoint[], months: number) {
  const rows = normalize(points);
  const end = rows.at(-1);
  if (!end || rows.length < 2) return null;
  const targetDate = addMonths(end[0], -months);
  const start = startPointForTarget(rows, targetDate, end[0]);
  // Require history reaching the requested boundary and a nearby actual
  // trading observation. A new listing or long missing interval is not
  // a trailing return, even if there are two later prices.
  if (!start || start[1] <= 0 || rows[0]![0] > targetDate) return null;
  const calendarGap = (Date.parse(start[0]+"T00:00:00Z") - Date.parse(targetDate+"T00:00:00Z")) / 86400000;
  if (!Number.isFinite(calendarGap) || calendarGap < 0 || calendarGap > 7) return null;
  return {
    startDate: start[0],
    endDate: end[0],
    startClose: start[1],
    endClose: end[1],
    returnPct: (end[1] / start[1] - 1) * 100
  };
}

// Keep chart zoom windows aligned to the exact validated return period.
// Do not infer missing points or extend a partial window into another date.
export function priceHistoryChartWindow(
  points: TwPriceHistoryPoint[],
  period: { startDate: string; endDate: string } | null
): TwPriceHistoryPoint[] {
  if (!period || period.startDate >= period.endDate) return [];
  return normalize(points).filter(([date]) => date >= period.startDate && date <= period.endDate);
}

export function maxDrawdownPct(points: TwPriceHistoryPoint[]) {
  const rows = normalize(points);
  if (rows.length < 2) return null;
  let peak = rows[0]![1];
  let maxDrawdown = 0;
  for (const [, close] of rows) {
    if (close > peak) peak = close;
    if (peak <= 0) continue;
    const drawdown = (close / peak - 1) * 100;
    if (drawdown < maxDrawdown) maxDrawdown = drawdown;
  }
  return maxDrawdown;
}

export function annualizedVolatilityPct(points: TwPriceHistoryPoint[]) {
  const rows = normalize(points);
  if (rows.length < 21) return null;
  const returns = [];
  for (let index = 1; index < rows.length; index += 1) {
    const previous = rows[index - 1]![1];
    const current = rows[index]![1];
    if (previous <= 0 || current <= 0) continue;
    returns.push(Math.log(current / previous));
  }
  if (returns.length < 20) return null;
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(1, returns.length - 1);
  return Math.sqrt(variance) * Math.sqrt(252) * 100;
}


export function relativePerformancePct(securityReturnPct: number | null, benchmarkReturnPct: number | null) {
  if (
    securityReturnPct === null ||
    benchmarkReturnPct === null ||
    !Number.isFinite(securityReturnPct) ||
    !Number.isFinite(benchmarkReturnPct) ||
    benchmarkReturnPct <= -100
  ) {
    return null;
  }

  return ((1 + securityReturnPct / 100) / (1 + benchmarkReturnPct / 100) - 1) * 100;
}

/** Security and benchmark must have unique, positive observed closes on the
 * exact same endpoints. A shifted trading window is not relative performance. */
export function exactRelativePricePerformancePct(period:{startDate:string;endDate:string;returnPct:number}|null|undefined,series:BenchmarkSeries|null){
  if(!period||!series||series.id!=="TWSE:TAIEX-PRICE"||series.returnType!=="price_return"||!validDate(series.asOf)||!validDate(period.startDate)||!validDate(period.endDate)||period.startDate>=period.endDate||period.endDate>series.asOf)return null;
  const relevant=series.points.filter(p=>p.date>=period.startDate&&p.date<=period.endDate);
  const audit=inspectHistory(relevant.map(p=>[p.date,p.value]));
  if(audit.conflictingDates.length||audit.invalidObservationCount)return null;
  const first=audit.rows[0],last=audit.rows.at(-1);
  if(first?.[0]!==period.startDate||last?.[0]!==period.endDate)return null;
  return relativePerformancePct(period.returnPct,(last[1]/first[1]-1)*100);
}

export function priceHistoryMetrics(points: TwPriceHistoryPoint[]) {
  const {rows,conflictingDates,invalidObservationCount,extremeGapDates}=inspectHistory(points);
  const latest = rows.at(-1) ?? null;
  const first = rows[0] ?? null;
  const malformed=conflictingDates.length>0||invalidObservationCount>0;
  const safeReturn=(months:number)=>{
    if(malformed)return null;
    const period=trailingPriceReturn(rows,months);
    return period&&!extremeGapDates.some(date=>date>period.startDate&&date<=period.endDate)?period:null;
  };
  return {
    points: rows,
    firstDate: first?.[0] ?? null,
    latestDate: latest?.[0] ?? null,
    conflictingDates,invalidObservationCount,extremeGapDates,
    oneMonth: safeReturn(1),
    threeMonth: safeReturn(3),
    sixMonth: safeReturn(6),
    oneYear: safeReturn(12),
    maxDrawdownPct: malformed||extremeGapDates.length?null:maxDrawdownPct(rows),
    annualizedVolatilityPct: malformed||extremeGapDates.length?null:annualizedVolatilityPct(rows)
  };
}
