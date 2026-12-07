# Taiwan trade settlement redesign (P0)

User requirement: remove the entire mandatory deposit flow from trade entry. Taiwan equity execution and T+2 settlement are distinct. Never invent an external cash flow or bank debit at execution.

## Release gates
- All Taiwan buy entry points (quick, first position, advanced) accept valid executed trades regardless of tracked cash or cash account existence; no deposit input, checkbox, or generated deposit.
- Buy/sell update inventory and average-cost/realized P&L at execution. Preserve actual bank cash; track signed unsettled payable/receivable separately, include it exactly once in NAV and exclude it from external flows/TWR. Do not assume actual settlement merely from calendar date. Trading-day calendar must handle holidays and exceptional closures; unknown dates stay unknown.
- Settlement confirmation must not be required to record trades; no invented deposits. Existing historical deposit records and cash-linked trades must remain intact, including rollback/correction and backup restore. Do not silently reinterpret legacy records.
- Verify persistence, net worth history, trade correction/reversal, multiple accounts, same-day netting, insufficient cash, zero cash, no cash account, and mobile flows. Do not release a UI-only bypass that inflates NAV or loses liabilities.
- Existing US cash controls are separate from Taiwan T+2; do not silently change them until their settlement semantics are defined.

## Confirmed current blockers
`quick-trade-form.tsx` requires funding and confirmation; `quick-trade.ts` creates a deposit and requires sufficient cash; `trade-inventory.ts` calls `nextCashSnapshot` on execution; `activity-ledger.tsx` also gates first and managed buys on sufficient cash. Removing the input alone is unsafe. Existing local data must not be deleted automatically.
