# Changelog — OnTrak Sync

## 2.2.0 — 2026-12-02

**Safe apply.** A bad update costs a canary, not a fleet, and an applied package set
can be put back.

- `waves.plan()` is the order an apply touches machines in: `apply_canary_targets`
  (default 1) alone first, then slices of `apply_wave_size` (5). `apply_findings`
  walks it and stops before the next wave is announced when a wave fails; later
  findings keep the status they had, and the run summary names the targets it did
  not reach. `apply_max_targets` caps the run; `apply_halt_on_failure` off is how a
  deployment asks to see every outcome at once.
- `applied_packages` records the version an apply replaced — the scan's `current` is
  overwritten by the next scan, so it cannot be the source — and `rollback.py`
  plans the reverts as an all-or-nothing set: apt as one pinned transaction per
  target, snap as `snap revert`. A finding with no recorded previous version, or a
  manager with no package revert, refuses the whole plan before the first command.
  The reverts are verified by re-reading the installed version, and the rollback is
  a run linked to the original behind `POST /api/rollback`.
- Exit pinned by `tests/test_waves.py`, `SafeApply` in `tests/test_applier.py` and
  `tests/test_rollback.py` (12 cases: exact argv, refusals, partial failure).

## 2.1.0 — 2026-12-02

**Approval workflows.** An approval is a decision with a shape, and the calendar
decides when any decision may be acted on.

- A maintenance calendar sits on top of the change freeze: `Policy.maintenance_windows`
  is a list of named windows (`{name, start, end, weekdays, start_hour, end_hour}`)
  and a configured calendar is an **allow-list** — a moment outside every window is
  outside the calendar. The freeze says "these weeks we do not patch", the calendar
  says "these are the windows we do", and both outrank `auto` in `Policy.action_for`
  because a mode may only do what the operator said it may. A half-written or
  backwards range, a weekday outside 0-6 and an equal start/end hour are all refused
  in one pass, and an entry this code cannot read covers nothing rather than
  everything — a typo must not authorise a 3am apply.
- An approval is a record, not a status word: `findings` carries `approved_by`,
  `approved_at`, `approval_expires_at` and `approval_reason` (additive columns, so a
  deployed database migrates). Approving names the actor, stamps an expiry from
  `Policy.approval_ttl_hours` (0 = never) at the moment of the decision, and an
  approval with no named approver, an unreadable or lapsed expiry, or a missing
  reason where the deployment requires one is refused with the sentence that says
  which of those it is.
- `apply_refusal` answers the calendar and the record together, so a route that
  asked only one of them cannot be a way around the other.

Next: 2.2 safe apply (canary → wave, rollback, blast-radius caps), 2.3 inventory
depth, 2.4 per-team scope. See [docs/roadmap.md](docs/roadmap.md).

## 2.0.0 — 2026-10-24

The family re-baseline. The scan → findings → apply console, the four honest
answers per target, the approval gate and change freeze, SSO/break-glass and the
opt-in unattended container rolls are now **2.0.0**. Next: approval workflows and
maintenance calendars (2.1), canary/rollback and blast-radius caps (2.2),
inventory depth (2.3), per-team scope (2.4), fleet remediation (3.0) and
continuous compliance (4.0). No code changed in this release. See
[docs/roadmap.md](../docs/roadmap.md).

## 1.2.0 — 2026-10-19

A family release-train bump: no change to this product in this release, moved so the
Network package and container update line stays comparable with the rest of the
family. The backend (`ontrak-sync/backend`) carries no version field, so it is
released with this one and cannot drift from it.

## 1.1.0

The product as it first shipped.
