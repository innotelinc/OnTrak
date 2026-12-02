# Changelog — OnTrak Sentinel

## 2.2.0 — 2026-12-02

**Packet extras.** Retention and control history are inside the signed record, not
beside it, and the same record has three shapes an auditor can actually open.

- `retention` states the declared window, the chain's true span and how many entries
  precede the window — carried, never trimmed, because a packet that dropped chain
  entries could not be verified. An unreadable setting falls back to the stated
  default rather than failing the export.
- `controlHistory` is derived from the trail's policy changes, bounded to 24 months
  and 200 rows with the true total; an exporter who may not read the trail gets a
  stated "not asserted" instead of an empty list claiming nothing changed.
- The compliance page links three variants of the same record: JSON, CSV (RFC-4180,
  hashes and signature included) and a one-page PDF whose xref offsets are real.
- Exit pinned by `tests/sentinel-packet-extras.test.ts` (tampering with retention or
  history after signing fails verification) and the route tests in
  `sentinel-console.test.ts`.

## 2.1.0 — 2026-12-02

**Vendor adapters.** Enforcement now reaches a device a deployment already runs,
without an operator writing the JSON body.

- `enforcement-vendor-cloudflare.ts` implements the existing `EnforcementPlane`
  seam for Cloudflare IP Access Rules: an `ACTIVE` `BLOCK` becomes one `ADDRESS`
  rule per target, noted `sentinel:<action id>` so Cloudflare's own log joins back
  to the alert, the approver and the evidence chain. Lifting deletes the rule it
  wrote, and after a restart it finds the rule by that note, so a TTL outlives the
  process that applied it and a sweep is idempotent.
- An action naming an `IDENTITY` or a `DEVICE` is refused **before dialling**: an
  address rule cannot express one, and half an action is not the action that was
  approved.
- `SENTINEL_ENFORCEMENT_VENDOR=cloudflare` selects it; an incomplete vendor
  configuration builds a plane that refuses with the reason rather than looking
  like a deployment with none. The generic JSON, recording and no-plane defaults
  are unchanged.
- The exit is a test that runs detection → block end to end through the adapter,
  not a description of one.

Next: 2.2 packet extras, 2.3 IdP availability, 3.0 unified risk & response. See
[ROADMAP.md](ROADMAP.md).

## 2.0.0 — 2026-10-24

The family re-baseline. S0–S4 — the IdP, SCIM/MFA/access reviews, Guard detection
from syslog/NetFlow/OTLP/pcap, policy-gated prevention with approvals and rollback,
alert delivery and mute, and the signed compliance packet — are now **2.0.0**.
Open next: vendor adapters (2.1), packet extras (2.2), IdP availability (2.3),
unified risk & response (3.0) and fleet-scale defense (4.0). No code changed in
this release. See [ROADMAP.md](ROADMAP.md).

## 0.2.0 — 2026-10-19

A family release-train bump: this product's code is unchanged in this release, and
the version moves so the seven names carry one comparable line. The work behind it
is in the shared surfaces these products sit on — the Engineer add-on and its
credit ledger, G0DM0D3, Genie's trusted-actor path, and the Network names that
front them (`re.ontrak.innotel.us`, `uc.genie.innotel.us`).

identity and the IDS/IPS console

## 0.1.0

The product as it first shipped.
