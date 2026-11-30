# Compact exploration phase

Measured baseline from PR211 run 46443806877 / ux-runtime-audit.json (390x844 workbench light, synthetic fresh browser): explore document 15661px, 71 visible controls, 20 below 44px, 2 axe rule violations (274 contrast nodes and 2 aria-prohibited-attr nodes). No claim of post-change savings until equal-data measurement.

Replace duplicated large industry cards with shared compact expandable ranking, six initially visible. All rows available by search or expand, full heatmap and multi-day rotation remain accessible, heatmap/rotation selects the same rank list. Market breadth bars have a valid role and textual counts. Both market and revenue share existing data loaders; no model or source change. Keep stale/offline/date warnings and distinguish market price from institutional archive. Mobile smoke verifies search, all rows, heatmap selection and revenue mode. Recheck same-data geometry, accessibility, iPhone screen. No new dependency.
