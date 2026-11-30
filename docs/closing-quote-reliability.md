# Closing quote reliability

2026-11-30 incident: main still published 2026-11-27 quotes, index, history. 14:03 push-triggered market refresh failed in core data and then non-fast-forward at commit; 14:11 market refresh canceled. Existing independent quote cron had no observed run on Nov 30 as of 22:06, despite configured retry slots. Last observed quote schedule Nov 27. Rerun requested independently. No fabricated dates.

Changes: verified market selection independently; no mixed/future dates, duplicate codes or major coverage regression; preserve prior source timestamps on failures; use official fallback; independent concurrency for short quote refresh, bounded time, extra 22:17 retry; optimistic rebase only if nonconflicting, refresh on conflict for quotes, fail closed for slow caches. Manual workflow rerun remains available. Scheduled GitHub jobs are best-effort, not SLA. Deployment verification still required.
