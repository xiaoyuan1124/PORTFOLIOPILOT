# Research priority roadmap (2026-11-30)

- [x] Weighted holding cost on stock and ETF research pages (pending CI).
- [x] Separate ETF directory from constituent availability; prioritize held/watched; no wrong-symbol fallback (pending CI).
- [ ] Expand verified issuer/exchange ETF adapters, including active ETFs. Currently three automated issuer sources; US ETF market data unsupported by Taiwan caches.
- [ ] Shared research cache, priority prefetch and daily per-symbol local snapshot with date/model/input validation. No upload of portfolio or watchlist. Daily public data jobs can run while app closed; private local calculations cannot be guaranteed while closed.
- [ ] Extend to all exploration panels, measure latency and add offline snapshot UX.
- [ ] Industry heatmap, breadth, multi-session relative strength and actual institutional sector flows.
- [ ] Generic backtesting, parameter optimization, custom formula DSL and professional chart integration.

- [x] Adaptive labeled axes and exact per-date asset values, classic and workbench (pending CI).
- [x] Detect and retry historical missing close/OHLCV dates in bounded market-wide batches (pending live refresh); never manufacture missing bars.
- [x] TAIFEX TX near-month official daily series with rollover disclosure and home market chart (pending CI and live source validation).
- [ ] Complete daily local snapshots, broader chart audit and ETF source adapters.

- [x] Persist latest 30 verified daily technical observations per tracked TW symbol (up to 100 symbols); read cache first, refresh at startup/resume, backfill observed history; pending CI. Still pending: six-factor snapshots, issuer composition differences, broader source prefetch and closed-app private computation limitations.

- [x] Visible scales for ETF history, constituent weights, portfolio impact, institutional flows, and quant scenario/backtest charts (pending CI); audit remaining non-Cartesian/specialized charts separately.
- [x] Market breadth by exchange and sector return heatmap with same-session filtering (pending CI). Multi-session rotation and actual institutional flows remain pending.

- [x] Fix nullable quant report axis calculation (pending CI). Add read-only PR live official data gate, with bounded 2-session history repair and TX verification, no production writes. Live tests must prove candle coverage improves and TX series includes at least two verified dates.

Live data check on 2026-11-30: 2 missing sessions repaired, 77,439 → 82,063 OHLCV records (+4,624); no unresolved market dates. Read-only runner only, production unchanged. TAIFEX CSV returned HTTP 520 and OpenAPI returned one close. Added bounded regular-session official daily report fallback, date verification and tests; raise standalone history repair batch to 24 dates while market refresh stays at 8. Re-run live gate before release.

2026-11-30: PR #199 passed CI, mobile, iOS and official live data verification and merged to main. TX live data 20 sessions (11/02–11/27); test repaired 4,624 candles. Production data refresh runs separately.
- [x] Daily precomputed 5/20 session sector relative strength, four-quadrant acceleration, and actual normalized institutional net-buy/volume medians with sample coverage guards (new PR; pending verification). Not actual cash-flow amounts or adjusted returns. No browser market-wide history scan for this panel.

- [x] Four domestic active ETF issuer adapters (00980A, 00985A, 00407A, 00410A) passed real issuer verification: 2026-11-27, respectively 49/50/50/19 domestic stock rows. Pending merged-branch CI and deployment. Added official reference links for 00411A, 00412A and 00418A only; dynamic and international security identity mapping still required. No third-party aggregation.

PR #202 verified and merged. Next: independent public issuer adapters for 00411A/00412A/00418A; raw security identity preserved, PCF separated, dated archive (60 snapshots/fund), optional domestic 00418A integration only if all securities map uniquely. Public endpoint discovery references: nctuwanglin/active-etf, not copied source code (no license declared); issuer URLs and field mapping facts independently implemented in JS. Pending live verification, CI and mobile. No paid API.

- [x] Add independent spot TAIEX daily chart to both home layouts with 20/60/120/240/480/all ranges, exact historical selection. Stock target 700 calendar days, TX target 260 verified sessions; live-data, CI and mobile passed before integration. Actual coverage pending production refresh.

- [x] Fix ETF own-security foreign/trust 10-session data independent of company fundamental gates; require official calendar and expose exact share counts, missing stays unknown. Auto-load shared archive. Pending CI.
- [x] Show average cost, current price, monetary unrealized P/L and percent directly in both holdings layouts; red positive, green negative even in trade-themed layout; USD converted at current FX with explicit limitations. Pending CI.
- [ ] Expand all ETF issuer adapters by official product class; domestic, cross-market, bond, derivative and multi-asset disclosure schemas differ. Do not claim full coverage from mere directory. Add dealer own/hedge net to institutional archive and validate against official totals.

- [x] Optional fifth archive field for official dealer net shares, cross-check direct vs total/own+hedge; older days remain unknown; total only when all three complete. Pending real data verification.

- [x] Extend verified-source adapters to five additional stock ETFs (00929,00991A,00984A,00993A,00402A), reuse official fund-list identity checks; add same price/return history for all Taiwan ETFs, top-1/top-10 and weight bars for global disclosures, clear coverage state, issuer links for 0050/0051/0056/006208/00878. Pending live verification; all-market full constituent coverage remains open, bond/futures/leveraged assets must use correct schemas.

- [x] Distinguish close-only verified quant window from failed historical OHLCV repair: use contiguous official benchmark calendar tail only, retain already saved valid closes, reject missing/duplicate or <120 sessions. Pending CI. 00411A verified as TPEx product, not TWSE; extended audit must verify its actual market and dealer components independently.

- [x] Fubon official asset sources 006208/0052/00692 returned 50/72/100 stocks and same-date official NAV/AUM/units (2026-11-27). 00878 Cathay public API returned 403; disabled its daily adapter pending an accessible official source, retaining separately tested parser only. No bypass. Yuanta requires verified full official holdings rather than top five. Pending final CI.
