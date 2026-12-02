# Uncensored Godmode (G0DM0D3) — roadmap

> **Re-baselined at 2.0 (2026-10-24).** The shipped front door is **2.0.0**; the
> next minor milestones are 2.1, 2.2, 2.3, and the next majors are 3.0 and 4.0.
> The portfolio view is [../../docs/portfolio-roadmap-v2.md](../../docs/portfolio-roadmap-v2.md).
>
> Status legend: `[x]` shipped · `[~]` in progress · `[ ]` planned.

## 1. Vision

The agent with the guardrails off, priced honestly: a small page at
`uc.genie.innotel.us` that takes a prompt, spends one credit, and streams Genie's
answer — plus a studio, a preview and a ship button, with the money and the
identity handled by the services that already own them.

```
browser ──▶ oauth2-proxy ──▶ g0dm0d3 ──▶ Genie     /api/chat          (SSE relayed)
                                 ├──────▶ OmniRoute /v1/chat/completions (studio, per-user key)
                                 └──────▶ Distro    /api/internal/...   (credits, identity, quota)
```

## 2. 2.0.0 — shipped baseline `[x]`

- `[x]` **One credit per run**, charged in the Distro control plane before
  anything happens; a run that never produced a byte is refunded under
  `refund-<run id>`, idempotently.
- `[x]` **The run id is the idempotency key** — a double submit, a retry or a
  reloaded tab charges once.
- `[x]` **Sign-in is the family's SSO**, and only when the deployment says the
  proxy is in front: with `G0DM0D3_TRUST_PROXY_HEADERS` unset every request is
  refused.
- `[x]` **Per-user gateway key** — the studio calls `/api/gateway/v1/…` on this
  origin; this app attaches the key Distro issued to the address, checks quota and
  records usage. The browser never holds a key.
- `[x]` **The model lists are the gateway's catalog** — race tiers and judge chain
  fill from `/api/gateway/v1/models`, so a retired model disappears without a
  deploy.
- `[x]` **Preview and ship** — the project's dev server proxied on this origin,
  and a ship path that adopts the workspace as a project and pushes it.
- `[x]` **Plan gate on both the page and the route** — a non-subscriber is offered
  the plans; an unaskable billing service gets a reload, never a paywall.
- `[x]` Refusals are specific: 400/401/402/403/502/503 with the body a page can
  act on.

**2.0 exit:** a signed-in person with a plan runs a prompt, sees it stream, and
the ledger shows exactly one credit spent against their own key — and a run that
never started shows a refund.

## 3. Next

### 2.1 — Run history `[x]`

**Goal:** a run is a thing you can find again.

- `[x]` A durable list of a person's runs with prompt, model, cost, duration and
  the artifacts they produced. `src/run-history.js` appends one JSON object per
  run to `G0DM0D3_RUN_HISTORY` (default `/var/lib/g0dm0d3/runs.jsonl`) at every
  exit the run route can take — `ran`, `stream_failed`, `refused`, `unavailable`,
  `denied` — so a run that was refunded reads as costing nothing rather than as a
  free success. `GET /api/runs` lists the caller's own runs newest first (with
  `limit` and `since`), and `GET /api/runs/<id>` returns one.
- `[x]` The owner is the filter, not a parameter: another account's run id reads as
  absent (404) rather than forbidden, so a guessed id reveals nothing. The prompt is
  kept — capped at 4,000 characters and flattened to one line — because it is the
  thing a person searches by; a torn last line from a killed writer is skipped so
  the runs before it survive.
- `[x]` Exit: a run from last week is inspectable without the browser tab. Proven by
  `test/run-history.test.js` (11 cases over the store: durability, ownership,
  ordering, `since`, truncation, torn lines, clamping) and by the three route tests
  in `test/app.test.js` (a served run appears with its cost and byte count, a
  refunded run records zero, and no identity reads nothing).

### 2.2 — Replay & diff `[ ]`

- `[ ]` Re-run a past prompt against a chosen model and diff the files/answer.
- `[ ]` Exit: a replay never double-charges and the diff is stored beside the
  original.

### 2.3 — Team credits `[ ]`

- `[ ]` Pools and per-team quotas on the existing ledger (no second ledger).
- `[ ]` Exit: a team's spend is attributable per person and capped per pool.

### 3.0 — Snapshot/rollback workspace `[ ]`

- `[ ]` Every run snapshots its workspace; a person can roll back to any run.

### 4.0 — Delegated autonomous runs `[ ]`

- `[ ]` Time-boxed runs under signed consent, still metered and still attributed.

## 4. Boundaries

- The money lives in the control plane; this app holds no ledger and no model key
  of its own.
- A header anyone can set is not a login; the proxy is trusted only when the
  deployment says so.
- Once bytes have streamed, a run is not refunded: "stop" must not be a way to get
  free runs.
