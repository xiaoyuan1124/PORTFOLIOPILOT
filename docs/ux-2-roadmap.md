# PortfolioPilot 2.0 UX roadmap

Goal: a daily personal investment cockpit, not a substitute for brokerage execution. Preserve both layout preferences, storage schema, official data guards and zero paid services.

## Phase 1 (this PR)
- Home market summary uses one shared component and two compact real-data sparklines; full charts retain date sliders, scales, periods and official source. Futures are regular-session near-month, not live/night market.
- Prioritize own assets and latest holding impact before market detail; distinguish net-worth changes including cash flows from estimated price impact.
- Keep existing portfolio/watch/explore navigation and remove redundant homepage shortcuts. Compact no-data charts, preserve expanded research.
- Shared quotes/revenue loader, consistent Taiwan market color variables across themes, reduced motion. No new dependencies.
- Test expanded charts and collapsed home on mobile. Measure actual scroll/button count with existing UX audit; no unmeasured performance claim.

## Next gates
- Canonical route/action registry; enumerate all visible controls by destination and context, preserve contextual shortcuts, avoid duplicated data models. Unified security detail and search; grouped advanced exploration.
- Design tokens, consistent typography, focus/contrast, spacing, loading/error/offline, privacy masking. Preserve palette choice; no forced migrations.
- Holdings list and realized/unrealized/dividend/fee/FX accounting; verify PR205 before release, ETF sources PR206 independently.
- Chart gestures, exact crosshair, transaction/cost markers, benchmark existing SVG vs Canvas (Lightweight Charts or KLineChart) before adding dependencies. Keep data-gap semantics.
- Automated task paths, both layouts and themes, 375/390/430/844, accessibility, reduced-motion, first screen and empty state, same-data baseline; actual iOS device performance still needs human verification.
- Target <=1800px/18 visible buttons home under matching fixtures, 1 tap holding costs, 2 taps security detail, LCP <=2.5s, INP <=200ms, CLS <=0.1, 60fps aspiration; targets not measured outcomes.

Phase 1 follow-up: navigation registry shares stable task IDs for primary navigation and quick search; workbench quick explore goes to the same market landing as bottom nav; advanced tools grouped without deleting features. Navigation scroll resets immediately to avoid animations competing with taps. Static registry tests verify no duplicated canonical quick destinations. Full per-control runtime audit and unified detail remain pending.

- Static TSX action inventory now scans every component and page for interactive templates, labels, handlers, IDs, and duplicate candidates. Existing browser comparison additionally reports all visible controls (including disclosure/link/input), sub-44px targets and repeated visible action IDs. Counts are not interchangeable with runtime rendered buttons; candidate overlaps require review.
