# Changelog — OnTrak Tix

## 2.1.0 — 2026-12-02

**Scale.** The milestone 2.0 named as "the only product with a measured failure
against a stated target" is met, so it is released rather than left as shipped
code with an open number.

- The inbox worklist is paged at the database (`listTicketPage`): the filter is a
  `WHERE`, the order an `ORDER BY`, the page a `LIMIT`, and the header's counts are
  one `groupBy`. Measured on the 1M-ticket tenant: page p95 **50.3 ms**, counts
  p95 **79.5 ms**, together **132.7 ms** — inside the 300 ms target.
- The reference mark is held in a row (`TicketSequence`) instead of derived from
  every reference already issued. Create p95 went to **357 ms** at 500 agents /
  50,000 tickets, against 2,238 ms before the fix.
- Both numbers and what they do not claim are recorded in
  [docs/load-test.md](docs/load-test.md).

Next: 2.2 availability (a write survives a node loss), 2.3 reporting at scale,
2.4 config as code. See [ROADMAP.md](ROADMAP.md).

## 2.0.0 — 2026-10-24

The family re-baseline. M0–M6 and every shipped part of M7 — assist, analytics,
backup/DR, SOC 2 controls, concurrent-write hardening and the recorded load
rehearsal — are now **2.0.0**. The two scale fixes the rehearsal named (a paged
worklist, and the reference mark held in a row) are **2.1**, followed by HA (2.2),
scheduled exports (2.3), config-as-code (2.4), evidence-grade assurance (3.0) and
the policy-bound desk (4.0). No code changed in this release. See
[ROADMAP.md](ROADMAP.md).

## 0.2.0 — 2026-10-19

A family release-train bump: this product's code is unchanged in this release, and
the version moves so the seven names carry one comparable line. The work behind it
is in the shared surfaces these products sit on — the Engineer add-on and its
credit ledger, G0DM0D3, Genie's trusted-actor path, and the Network names that
front them (`re.ontrak.innotel.us`, `uc.genie.innotel.us`).

the service desk: tickets, queues, the customer view

## 0.1.0

The product as it first shipped.
