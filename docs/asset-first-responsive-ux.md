# Asset-first responsive UX

Phase 1 implementation: fixed net worth and holdings summary in both layouts, shared transaction form, collapsed held-company notices after daily contributors, independent responsive secondary lanes, compact common cards and 64px tablet navigation. Saved custom module order is preserved; reset to defaults to adopt new default ordering. Workbench privacy hides the holdings summary and existing sensitive components. No price, snapshot, or trade calculation changes. No new dependency or paid service.

Remaining scope: unified security action sheet and tablet master/detail research, trade search unification (especially new US holdings), full ETF tab redesign, column preferences and data-source consolidation. Validate on real iPad before merging.

Phase 2: unified buy search for existing holdings and new official Taiwan listings; sell percentage shortcuts; searchable compact ETF constituents with official-identity-safe Taiwan stock links; wide-screen persistent stock browser and price chart first. Added iPad portrait/landscape geometry and trade entry smoke tests. New US positions still use the existing advanced import path; full settings reorganization, customizable holdings table and ETF tabs remain follow-up scope.

Phase 3: optional compact/detail/allocation holdings display using the same holdings and P&L model, stored as presentation-only preference; settings section shortcuts, side-by-side theme/layout on wide screens; ETF section shortcuts and removed one-card two-column blank area. Remaining: full independent ETF tab panes, user-defined table columns, universal action sheet, global data refresh coordinator, and real-device visual review.

Tablet follow-up: compact holdings now use separate price, PnL and allocation columns when actual content width is at least 680px; detailed cards may use two columns on wide content. All modes use the same data, and tablet smoke checks mode changes, viewport overflow and captures screenshots. Settings and deep ETF grid cards no longer stretch to the tallest neighboring card. No accounting changes.

Motion phase 1: native CSS entry transitions, modal/search opening, exact-value fades, navigation feedback, disclosure fade and loading indicator. Default subtle motion, expressive and off settings persist separately from portfolio state; OS reduced motion always wins. No animated intermediate financial values, no new packages, no forced splash or navigation delay. Browser tests cover preference persistence, reduced motion and unchanged financial storage.
