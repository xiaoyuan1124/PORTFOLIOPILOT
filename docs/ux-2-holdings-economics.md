# UX 2.0 — holdings economics extraction

Extracts only already implemented position-profit and holding display changes from PR205 (head 48cdea064b00d8b98e280ce5627a11f8bacc3137). Main holdings blob was identical to PR205 base. No issuer, institutional, live request, quant or CSV algorithm changes. PR205 remains untouched; reconcile its overlapping holdings patch before subsequent merge. PR205 live check previously failed on TWSE 2026-11-19 timeout and mobile smoke timed out on CSV undo heading; do not bundle those failures into this daily-use improvement.

- Both layouts show per-share native currency cost/current price and unrealized price P&L amount plus return. Cash and invalid cost/price have no invented return; USD conversion uses current FX and is not historical FX gain.
- Workbench removes dedicated research icon by making verified stock identity the research destination; management dialog remains. Dense three-column layout separates security, value/P&L and 44px management action. No nested buttons or broker orders.
- Add return sorting; unknown cost/price sorts after calculable values; preserve account and search filters.
- Mobile smoke checks visible cost, current price and P&L without disclosure. Tests use synthetic/demo state. Physical iPhone visual review remains pending.
