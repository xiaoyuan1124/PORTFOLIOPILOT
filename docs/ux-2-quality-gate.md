# UX 2.0 quality gate — phase 1

Based on the verified 11/30 smoke run 46437353690: 499 static interactive sites, 26 same-label groups and 36 same-handler candidates; these are not runtime counts. The previous density script incorrectly excluded the visible summary of closed details. Fix the measurement and do not compare old counts without a new baseline.

- Existing market disclosure now checks listed/OTC quotes, two indices and history index using independent outcomes. Never equate alignment with today's trading session; do not write holdings or claim every security is complete.
- Canonical quick-search destination only hides an official result if a visible holding actually opens that verified venue/security. Unknown and ambiguous holdings do not hide valid results.
- Home hides unusable chart selectors in private/insufficient-snapshot mode; preserve data and range controls when history exists. Shared chart text/tooltip/focus tokens and minimum touch targets for selected controls.
- Existing mobile workflow adds an axe-core (MPL-2.0) test-only scanner, pinned version, on standard runner. Runtime inventory covers both layouts, three home themes, primary navigation and quick search. Findings are report-only; runtime script errors fail the job. No telemetry or paid service, no production package additions.
- Open PR205/206 and 191/193/194/195 remain untouched; reconcile overlapping changes before release. Holding cost UI and accounting are already being developed in PR205; do not duplicate in this phase.
- Next: triage runtime results by actual destination, fix contrast/labels, build same-data fixtures and check tap paths, then evaluate SVG vs Canvas with real date gaps and iPhone device metrics. Lightweight Charts requires attribution; don't replace chart engine before comparative validation.

References: https://playwright.dev/docs/accessibility-testing ; https://github.com/dequelabs/axe-core ; https://github.com/GoogleChrome/web-vitals ; https://github.com/tradingview/lightweight-charts .
