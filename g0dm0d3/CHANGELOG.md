# Changelog — Uncensored Godmode (G0DM0D3)

## 2.1.0 — 2026-12-02

**Run history.** A run is now a thing you can find again.

- Every run appends one line to `G0DM0D3_RUN_HISTORY` (default
  `/var/lib/g0dm0d3/runs.jsonl`): prompt, model, credits actually spent, balance,
  start and end with the duration, bytes served, the artifacts the caller reported,
  and the session — at whichever exit the run took (`ran`, `stream_failed`,
  `refused`, `unavailable`, `denied`).
- A refunded run records **zero** cost, so the history agrees with the ledger
  instead of reading like a free success.
- `GET /api/runs` lists the caller's own runs newest first (`limit`, `since`);
  `GET /api/runs/<id>` returns one. Ownership is the filter, so another account's
  id reads as absent rather than forbidden.
- A torn last line — a writer killed mid-append — is skipped, and the prompt is
  capped and flattened so the file stays a file.

Next: 2.2 replay and diff, 2.3 team credits, 3.0 the snapshot/rollback workspace.
See [docs/roadmap.md](docs/roadmap.md).

## 2.0.0 — 2026-10-24

The family re-baseline. The metered front door to Genie — one credit per run, the
run id as idempotency key, refunds for a run that never produced a byte, SSO, the
per-user gateway key, the gateway's own model catalog, preview/ship, and the plan
gate on both the page and the route — is now **2.0.0**.

Next: run history (2.1), replay and diff (2.2), team credit pools (2.3), snapshot
and rollback (3.0) and delegated autonomous runs under signed consent (4.0). No
code changed in this release. See [docs/roadmap.md](docs/roadmap.md).

## 0.1.0

The product as it first shipped: a credit-metered page that takes a prompt, spends
a credit and streams Genie's answer.
