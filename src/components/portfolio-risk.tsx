"use client";

import { AlertTriangle, Info, Layers3, ShieldCheck } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { AppState } from "@/lib/types";
import type {Density} from "@/lib/app-density";
import { buildPortfolioRiskNotices, calculatePortfolioRisk, portfolioRiskNoticeThresholds, riskDecomposition, type RiskSlice } from "@/lib/portfolio-risk";
import { money } from "@/lib/utils";
import { Badge, Card, CardContent, InfoDisclosure } from "./ui";
import {PortfolioStressTest} from "./portfolio-stress-test";
import {EtfOverlap} from "./etf-overlap";

function pct(value: number) {
  return `${value.toFixed(2)}%`;
}

function ExposureRow({ label, valueTwd, portfolioPct, helper }: {
  label: string;
  valueTwd: number;
  portfolioPct: number;
  helper?: string;
}) {
  const width = Math.max(0, Math.min(portfolioPct, 100));
  return (
    <div className="rounded-2xl border border-black/6 p-3.5 dark:border-white/8">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{label}</p>
          {helper ? <p className="mt-1 text-xs pp-readable-muted">{helper}</p> : null}
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold tabular-nums">{pct(portfolioPct)}</p>
          <p className="mt-1 text-xs pp-readable-muted">{money(valueTwd)}</p>
        </div>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-black/5 dark:bg-white/8">
        <div className="h-full rounded-full bg-[#486b58] dark:bg-[#a8c4b2]" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

function SliceList({ rows, empty }: { rows: RiskSlice[]; empty: string }) {
  if (!rows.length) return <p className="py-8 text-center text-sm pp-readable-muted">{empty}</p>;
  return (
    <div className="space-y-2.5">
      {rows.map((row) => (
        <ExposureRow key={row.key} label={row.label} valueTwd={row.valueTwd} portfolioPct={row.portfolioPct} />
      ))}
    </div>
  );
}

function CompanyExposureChart({
  rows,
  portfolioValueTwd
}: {
  rows: ReturnType<typeof calculatePortfolioRisk>["companyExposures"];
  portfolioValueTwd: number;
}) {
  const data = rows.slice(0, 8).map((row) => ({
    label: row.symbol,
    directPct: portfolioValueTwd > 0 ? row.directValueTwd / portfolioValueTwd * 100 : 0,
    implicitPct: portfolioValueTwd > 0 ? row.implicitValueTwd / portfolioValueTwd * 100 : 0
  }));

  if (!data.length) return null;

  return (
    <div className="mt-4 h-[250px] w-full" aria-label="前八大公司真實曝險百分比圖">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 0 }}>
          <XAxis type="number" tick={{ fontSize: 12 }} tickFormatter={(value) => Number(value).toFixed(0) + "%"} />
          <YAxis dataKey="label" type="category" width={54} axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
          <Tooltip
            cursor={{ fill: "rgba(69,107,88,.07)" }}
            formatter={(value, name) => [Number(value).toFixed(2) + "%", name === "directPct" ? "直接持股" : "ETF 隱含"]}
          />
          <Bar dataKey="directPct" stackId="company" fill="var(--pp-risk-direct)" isAnimationActive={false} radius={[5, 0, 0, 5]} />
          <Bar dataKey="implicitPct" stackId="company" fill="var(--pp-risk-indirect)" isAnimationActive={false} radius={[0, 5, 5, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PortfolioRisk({ state,density="standard" }: { state: AppState;density?:Density }) {
  const risk = calculatePortfolioRisk(state.holdings, state.etfCompositions, state.usdTwd);
  const notices = buildPortfolioRiskNotices(risk);
  const diagnosis=riskDecomposition(risk);

  return (
    <div className="space-y-4 md:space-y-6">
      <Card>
        <CardContent>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#edf2ee] text-[#335b46] dark:bg-[#17201b] dark:text-[#a8dab8]">
                <ShieldCheck size={19} />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.14em] pp-readable-muted">Portfolio Risk · Local-first</p>
                <h3 className="mt-1 text-xl font-semibold">曝險與集中度</h3>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-black/50 dark:text-white/50">
                  先看穿透後真正集中在哪些公司與產業；未解析 ETF 保留為未知，不硬猜。
                </p>
              </div>
            </div>
            <Badge tone={diagnosis.coverage===null?"neutral":diagnosis.coverage>=99.999?"good":"warn"}>證券曝險覆蓋 {diagnosis.coverage===null?"不適用":pct(diagnosis.coverage)}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="risk-diagnosis"><CardContent className="space-y-3"><div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-semibold">資產曝險構成</h3><span className="text-xs pp-readable-muted">以全部帳面資產為分母</span></div>
       {diagnosis.valid?<><div className="pp-risk-composition" aria-hidden="true">{diagnosis.rows.map(r=><span key={r.key} data-kind={r.key} style={{width:r.pct+"%"}}/>)}</div><div className="pp-risk-legend">{diagnosis.rows.map(r=><div className="min-w-0" key={r.key}><p className="text-xs pp-readable-muted"><span className="pp-risk-dot" data-kind={r.key}/> {r.label}</p><strong className="tabular-nums" data-testid={"risk-part-"+r.key}>{pct(r.pct)}</strong>{density!=="comfortable"&&<p className="text-xs pp-readable-muted">{money(r.value)}</p>}</div>)}</div>
       <p className="text-xs pp-readable-muted">{diagnosis.coverage===null?"目前沒有證券部位，穿透覆蓋率不適用。":risk.unresolvedEtfValueTwd>0?"尚有 ETF 權重無法解析，已知公司或產業曝險可能低估實際集中程度。":"目前帳面證券曝險已解析；仍受價格、匯率及成分資料日期限制。"}</p>
       {risk.largestCompany&&<div className="rounded-lg border border-current/10 p-2"><p className="text-xs pp-readable-muted">最大已知證券曝險</p><div className="flex flex-wrap items-baseline justify-between gap-2"><strong>{risk.largestCompany.symbol} {risk.largestCompany.name}</strong><strong className="tabular-nums">{pct(risk.largestCompany.portfolioPct)}</strong></div>{density==="comfortable"&&<p className="text-xs pp-readable-muted">即使分開買股票與 ETF，仍可能集中在同一檔證券。</p>}</div>}
       {diagnosis.duplicate.length>0&&<details className="border-t border-current/10"><summary className="min-h-11 flex items-center text-sm font-medium cursor-pointer">重複持有來源 · {diagnosis.duplicate.length} 檔已知證券</summary><div className="space-y-2">{diagnosis.duplicate.slice(0,8).map(r=><div key={r.market+":"+r.symbol} className="rounded-lg border border-current/10 p-2 text-xs"><div className="flex flex-wrap justify-between gap-1"><strong>{r.symbol} {r.name}</strong><strong className="tabular-nums">{pct(r.portfolioPct)}</strong></div><p>直接 {money(r.directValueTwd)} · ETF {money(r.implicitValueTwd)}</p><p className="pp-readable-muted">ETF 來源：{[...new Set(r.contributions.map(c=>c.etfSymbol+"（"+c.asOf+"）"))].join("、")}</p></div>)}{diagnosis.duplicate.length>8&&<p className="text-xs pp-readable-muted">其餘證券可於下方公司曝險列表查看。</p>}</div></details>}
       </>:<p className="text-xs pp-readable-muted">目前沒有可分解的有效資產，或帳面加總不一致，暫不顯示比例圖。</p>}
       <InfoDisclosure summary="資料與計算限制">依本機已保存的股價、匯率及成分資料估算，可能包含手動匯入及不同日期快照，並非即時或經審計的實際曝險。市場與代號辨識證券，不合併不同上市股別；未解析部分不分配給任何公司。</InfoDisclosure></CardContent></Card>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card><CardContent><p className="text-xs pp-readable-muted">最大單一公司</p><p className="mt-2 text-xl font-semibold">{risk.largestCompany ? pct(risk.largestCompany.portfolioPct) : "—"}</p><p className="mt-1 text-xs pp-readable-muted">{risk.largestCompany ? `${risk.largestCompany.name} · ${money(risk.largestCompany.totalValueTwd)}` : "沒有已解析公司曝險"}</p></CardContent></Card>
        <Card><CardContent><p className="text-xs pp-readable-muted">Top 5 公司合計</p><p className="mt-2 text-xl font-semibold">{pct(risk.top5CompanyPct)}</p><p className="mt-1 text-xs pp-readable-muted">完整投資組合為分母</p></CardContent></Card>
        <Card><CardContent><p className="text-xs pp-readable-muted">最大產業</p><p className="mt-2 text-xl font-semibold">{risk.largestSector ? pct(risk.largestSector.portfolioPct) : "—"}</p><p className="mt-1 text-xs pp-readable-muted">{risk.largestSector?.label ?? "沒有已解析產業曝險"}</p></CardContent></Card>
        <Card><CardContent><p className="text-xs pp-readable-muted">未解析 ETF</p><p className="mt-2 text-xl font-semibold">{pct(risk.unresolvedEtfPct)}</p><p className="mt-1 text-xs pp-readable-muted">{money(risk.unresolvedEtfValueTwd)} 不做推估</p></CardContent></Card>
      </section>


      <Card>
        <CardContent>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[.14em] pp-readable-muted">Risk Notices</p>
              <h3 className="mt-1 font-semibold">集中度與重複曝險提醒</h3>
              <p className="mt-1 max-w-3xl text-xs leading-5 text-black/42 dark:text-white/42">
                用固定產品閾值把值得檢查的曝險先浮上來；這些是注意提示，不是買賣建議或個人化風險評級。
              </p>
            </div>
            <Badge tone={notices.some((notice) => notice.severity === "attention") ? "warn" : "good"}>
              {notices.length ? `${notices.length} 項提醒` : "沒有觸發提醒"}
            </Badge>
          </div>

          {notices.length ? (
            <div className="mt-4 grid gap-2 md:grid-cols-2">
              {notices.map((notice) => {
                const attention = notice.severity === "attention";
                const Icon = attention ? AlertTriangle : Info;
                return (
                  <div
                    key={notice.id}
                    className={attention
                      ? "rounded-2xl border border-[#b98b57]/22 bg-[#f5ece1]/65 p-3.5 dark:border-[#b98b57]/18 dark:bg-[#2a2117]/65"
                      : "rounded-2xl border border-black/6 bg-black/[.018] p-3.5 dark:border-white/8 dark:bg-white/[.025]"}
                  >
                    <div className="flex items-start gap-2.5">
                      <Icon size={16} className={attention ? "mt-0.5 shrink-0 text-[#8b6538] dark:text-[#e0bd8c]" : "mt-0.5 shrink-0 pp-readable-muted"} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{notice.title}</p>
                        <p className="mt-1 text-xs leading-5 text-black/48 dark:text-white/48">{notice.detail}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="mt-4 rounded-2xl border border-[#6c8c79]/20 bg-[#edf2ee] px-4 py-3 text-sm text-[#335b46] dark:border-[#6c8c79]/18 dark:bg-[#17201b] dark:text-[#a8dab8]">
              目前已解析資料沒有觸發固定注意閾值；不代表整體風險低或未解析部位沒有集中風險。
            </div>
          )}

          <InfoDisclosure summary="提醒閾值怎麼設定" className="mt-3">
            最大單一公司 ≥ {portfolioRiskNoticeThresholds.largestCompanyPct}%、
            前五大公司 ≥ {portfolioRiskNoticeThresholds.top5CompanyPct}%、
            最大產業 ≥ {portfolioRiskNoticeThresholds.largestSectorPct}%、
            直接＋ETF 的同一公司總曝險 ≥ {portfolioRiskNoticeThresholds.duplicateCompanyPct}% 時顯示注意提醒。
            未解析 ETF ≥ {portfolioRiskNoticeThresholds.unresolvedEtfPct}% 或證券曝險覆蓋低於 {portfolioRiskNoticeThresholds.riskCoveragePct}% 時則另外顯示資料完整度提醒。
          </InfoDisclosure>
        </CardContent>
      </Card>

      <PortfolioStressTest state={state}/>
      <EtfOverlap state={state}/>
      <section className="grid gap-4 xl:grid-cols-[1.1fr_.9fr]">
        <Card>
          <CardContent>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.14em] pp-readable-muted">Company Concentration</p>
                <h3 className="mt-1 font-semibold">公司曝險</h3>
              </div>
              <Layers3 size={18} className="text-black/30 dark:text-white/30" />
            </div>
            {risk.companyExposures.length ? (
              <>
                <CompanyExposureChart rows={risk.companyExposures} portfolioValueTwd={risk.portfolioValueTwd} />
                <div className="mt-2 flex flex-wrap gap-4 text-xs text-black/42 dark:text-white/42">
                  <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[var(--pp-risk-direct)]" />直接持股</span>
                  <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[var(--pp-risk-indirect)]" />ETF 隱含</span>
                </div>
                <div className="mt-4 space-y-2.5">
                  {risk.companyExposures.slice(0, 8).map((exposure) => (
                    <ExposureRow
                      key={`${exposure.market}:${exposure.symbol}`}
                      label={exposure.name}
                      valueTwd={exposure.totalValueTwd}
                      portfolioPct={exposure.portfolioPct}
                      helper={`${exposure.symbol} · 直接 ${money(exposure.directValueTwd)} / ETF ${money(exposure.implicitValueTwd)}`}
                    />
                  ))}
                </div>
                {risk.companyExposures.length > 8 ? (
                  <InfoDisclosure summary={`查看其餘 ${risk.companyExposures.length - 8} 個公司曝險`} className="mt-3">
                    <div className="space-y-2.5">
                      {risk.companyExposures.slice(8).map((exposure) => (
                        <ExposureRow
                          key={`${exposure.market}:${exposure.symbol}:more`}
                          label={exposure.name}
                          valueTwd={exposure.totalValueTwd}
                          portfolioPct={exposure.portfolioPct}
                          helper={`${exposure.symbol} · 直接 ${money(exposure.directValueTwd)} / ETF ${money(exposure.implicitValueTwd)}`}
                        />
                      ))}
                    </div>
                  </InfoDisclosure>
                ) : null}
              </>
            ) : <p className="py-8 text-center text-sm pp-readable-muted">目前沒有已解析的公司曝險。</p>}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardContent>
              <p className="text-xs font-semibold uppercase tracking-[.14em] pp-readable-muted">Sector Exposure</p>
              <h3 className="mt-1 font-semibold">產業曝險</h3>
              <div className="mt-4"><SliceList rows={risk.sectorExposures.slice(0, 12)} empty="目前沒有可分類的產業曝險。" /></div>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <p className="text-xs font-semibold uppercase tracking-[.14em] pp-readable-muted">Market Exposure</p>
              <h3 className="mt-1 font-semibold">市場／地區曝險</h3>
              <div className="mt-4"><SliceList rows={risk.marketExposures} empty="目前沒有可分類的市場曝險。" /></div>
            </CardContent>
          </Card>
        </div>
      </section>

      <Card>
        <CardContent>
          <h3 className="font-semibold">集中度摘要</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="mini-metric"><span>Resolved company HHI</span><strong>{risk.resolvedCompanyHhi === null ? "—" : risk.resolvedCompanyHhi.toFixed(0)}</strong></div>
            <div className="mini-metric"><span>等效公司數</span><strong>{risk.effectiveCompanyCount === null ? "—" : risk.effectiveCompanyCount.toFixed(2)}</strong></div>
            <div className="mini-metric"><span>Top 3 產業</span><strong>{pct(risk.top3SectorPct)}</strong></div>
            <div className="mini-metric"><span>現金</span><strong>{pct(risk.cashPct)}</strong></div>
          </div>
          <InfoDisclosure summary="HHI 與覆蓋率怎麼解讀" className="mt-4">
            HHI 只對已解析的公司曝險計算，範圍 0–10,000，數字越高代表已解析部位越集中；它不是投資建議或風險評級。已解析公司曝險 {money(risk.resolvedCompanyValueTwd)}（占總資產 {pct(risk.resolvedCompanyPct)}），證券投資部位 {money(risk.investedValueTwd)}，未解析 ETF {money(risk.unresolvedEtfValueTwd)}。未解析 ETF 與現金不會被硬塞進公司 HHI。
          </InfoDisclosure>
        </CardContent>
      </Card>
    </div>
  );
}
