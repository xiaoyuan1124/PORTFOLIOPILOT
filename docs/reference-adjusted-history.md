# Reference-adjusted research history (P0, foundation)
Raw TWSE/TPEx quotes, OHLCV, personal ledger, NAV and executable backtest fills remain unchanged.

The research-only module accepts an explicitly attested complete per-symbol event coverage window and an as-of session. It applies exchange reference / previous-close ratios, or inverse confirmed new/old share ratios, strictly to sessions before the effective date. It checks the previous raw close against the exchange reference record, requires adjacent verified trading sessions, and rejects conflicting same-day events, unverified coverage, unsupported sources and invalid values. It does not infer events from price gaps. Future events do not affect earlier as-of calculations.

Official public reference pages:
- TWSE: https://www.twse.com.tw/zh/announcement/ex-right/twt49u.html
- TPEx: https://www.tpex.org.tw/zh-tw/announce/market/ex/cal.html
- MOPS: https://mops.twse.com.tw/

Domain validation is a guard, not proof of authenticity or completeness. The result is a reference-adjusted price research series, not a dividend-reinvested total return series. Adjusted OHLC is price-only; do not combine it with raw share volume or use it as executable fills. No change to existing portfolio share-adjustment ledger.

Remaining: verify free historical access and usage terms for both venues and splits/reverse splits; implement source adapters with explicit per-date successful coverage and provenance; verify event identities, reconcile combined events and alternative reference prices, build cache and independent completeness audit; expose optional chart mode only for covered symbols; derive point-in-time indicators and backtest signals separately from raw executable fills and account for actual cash/share events. Do not activate UI or claim full history adjustment before these gates. No paid service introduced.
