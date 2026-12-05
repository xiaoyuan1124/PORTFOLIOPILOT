# Overseas ETF identity evidence — phase 1

Reviewed 2026-12-05 against repository disclosure 00412A, fund assets as of 2026-12-02, issuer source https://etf.allianzgi.com.tw/etf-info/E0004?tab=6. This is an audit of listing candidates, not a historical security master, price feed, or portfolio data update.

## Source selection
- SEC EDGAR company/ticker/exchange associations: https://www.sec.gov/files/company_tickers_exchange.json
- Documentation and limitations: https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data — SEC does not guarantee accuracy or scope; company identifiers do not uniquely identify share classes. Future automated access must follow SEC fair-access and contact requirements.
- Nasdaq Trader directory field definitions (candidate for independent listed security checks, redistribution terms to review before publication): https://www.nasdaqtrader.com/Trader.aspx?id=symboldirdefs

## 00412A observed US rows
| Disclosed code | Weight (%) | SEC CIK | Exchange |
| --- | ---: | ---: | --- |
| AVGO US | 2.03 | 1730168 | Nasdaq |
| INTC US | 1.88 | 50863 | Nasdaq |
| AMD US | 1.76 | 2488 | Nasdaq |
| NVDA US | 1.55 | 1045810 | Nasdaq |
| MRVL US | 1.34 | 1835632 | Nasdaq |
| GLW US | 0.97 | 24741 | NYSE |
| LITE US | 0.92 | 1633978 | Nasdaq |
| TXN US | 0.84 | 97476 | Nasdaq |
| SMTC US | 0.72 | 88941 | Nasdaq |
| SITM US | 0.68 | 1451809 | Nasdaq |

First eight associations checked in the SEC directory response; SMTC and SITM additionally checked in recent SEC common-stock filings:
- https://www.sec.gov/Archives/edgar/data/88941/000008894126000048/smtc-20261025.htm
- https://www.sec.gov/Archives/edgar/data/1451809/000145180926000077/sitm-20260930.htm

Total observed US listing-candidate weight: 12.69 percentage points, in addition to 53.69 percentage points of existing TW matching. Potential combined coverage 66.38% only after full validation and integration. No change to production or current exposure calculations in this phase. Names/tickers verified as associations, not continuous ownership or historical as-of identity.

## Implementation
`src/lib/sec-listing-candidates.ts` validates the expected SEC schema, restricts candidate exchanges to Nasdaq/NYSE, refuses ambiguous symbols and requires equivalent normalized issuer names. It does not fetch data, create a security key, automatically accept an ADR or share class, or calculate exposure. Four fixture tests cover matching, exclusion, conflicts and malformed data. No additional package or paid API.

Next: verify whole live file against parser, implement approved zero-cost fetch/cache with provenance and expiry, confirm ordinary share class/venue evidence and historical matching policy, then connect US rows to research-only exposure calculations. Other-market suffixes (JP/KS/HK/C2) remain unresolved for security matching. Do not silently merge cross-listed companies or equate issuer CIK with security identity.

## Phase 2 — optional official listing cache

The existing market-data workflow now calls `node scripts/update-sec-candidates.mjs` after fund disclosures. Node 24 executes the shared TypeScript parser directly; no npm package or extra scheduled runner is required. The script makes one request to the exact SEC HTTPS JSON URL, with a maintained contact address in its User-Agent. Configure repository Settings → Secrets and variables → Actions → New repository secret named `SEC_CONTACT_EMAIL` with an authorized, monitored contact mailbox. Do not put that address in source files or the public cache. No secret is created by this change. Without it, the step explicitly skips and does not claim a successful fetch.

A successful request validates the complete directory before selecting rows relevant to disclosed US fund-asset tickers; PCF is not used to select tickers. The cache is written atomically to `public/data/us-etf-listing-candidates.json`; HTTP failures (including 403/429), timeouts, schema failures and incomplete directories retain the previous file. No bypass or retries. No successful fetch has been executed as part of this implementation. Existing candidate data remains explicitly dated and expires after seven days; offline data does not generate candidates.

The optional ETF research disclosure shows source date, fund disclosure date, ticker/name comparison, candidate exchange and CIK, and candidate weight separate from verified exposure. It loads on expansion, does not change overlap or personal asset calculations, and never labels an association as a share-class or historical identity. Unit tests and synthetic browser fixture exercise the pipeline without calling SEC. Live request and historical/security-class verification are separate gates.
