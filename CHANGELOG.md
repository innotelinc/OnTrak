# Changelog — Ontrak ITS / the training range

## Unreleased — OnTrak Bolt is published at 2.1.0

Bolt now reports **2.1.0**, the family line it shipped onto, and it is published
like the rest of them: `scripts/publish-images.sh` builds `ontrak-bolt` at the
`bolt-ai-production` stage and `g0dm0d3` at the `runtime` stage it names, so both of
the images `docker-compose.all.yml` names by tag can be pulled by a deployment that
builds nothing — before this they were the two the deployment had to have published
by hand. `publish.yml` now publishes the same four images a release: Bolt, G0DM0D3
and Portal were in the script and missing from the workflow, so a release cut in CI
left three products pinned to tags it had never pushed.

The registry has a definition and a home that is meant to keep it. `deploy/registry.yml`
runs `registry:2` with deletes enabled and its data in a bind mount, `make registry-up`
creates it on a host, and the images now live on the build host (`192.168.1.54:5000`)
rather than only on the Coolify machine that hosts neither the builds nor the
deployment. A deployment reaching it through `registry-mirrors` still pulls the plain
`innotel/<product>:<tag>` name.

`scripts/deploy.sh` refuses to start a **build** on a host that cannot carry one — the
family's deployment has 3 GB and was rebooted mid-build — and names the pull deploy
instead. A pinned deploy is untouched: it builds nothing, which is the point.

`bolt.ontrak.technology` is the family's eighth name and its seventh product: the app
builder, running from `docker-compose.all.yml` (`bolt-app`) beside Genie. It is not
reachable directly. `bolt-app` publishes no port and `bolt-sso` — an oauth2-proxy against
the same `ontrak` OIDC client as the portal, gated to `ontrak-sysadmins` and
`ontrak-admins` — holds the port the edge forwards to, because the builder has no
account model of its own and spends the deployment's gateway key on every turn. Its
gateway key is `cerulean/ontrak/bolt#OMNIROUTE_API_KEY` in Cerulean Vault, resolved by
the image's entrypoint; the proxy's three credentials are `cerulean/ontrak/bolt-sso`,
resolved by `scripts/deploy.sh`. `docs/family-operations.md` carries the row, the name,
and the callback (`https://bolt.ontrak.technology/oauth2/callback`).

## 2.1.0 — 2026-12-02

**Authoring at scale (2.1), and the classroom's completion handoff (Class 2.1).**

- Scenario versioning — draft → publish with one-click rollback and a readable change
  history per scenario — plus import/export bundles (a bundle carries the grading
  contract and no local row state, is refused when it cannot grade anybody, and always
  imports as a draft) and collaborative authoring: threaded comments, submit →
  approve/request changes, a publish gate (`ONTRAK_SCENARIO_REVIEW_REQUIRED`) that the
  author cannot self-approve, and approval invalidation when a grading-shape edit lands.
- The workflow now lives in `src/lib/scenario-workflow.ts` behind an injected store, so
  the server actions keep only the session and redirect shell. `tests/scenario-workflow.test.ts`
  drives two authors through it (save, submit, no self-approval, approve → publish, an
  edit that invalidates the approval, revisions 1–2, rollback writing revision 3), and
  `scripts/verify-scenario-review.ts` runs the same functions against PostgreSQL,
  asserting the published definition, revisions 1–3 and the audit trail, then deleting
  what it made.
- Classroom completion handoff: `POST /api/v1/classroom/completions` accepts an
  `openmaic:<classroom>:<learner>:<lesson>` report, is idempotent by that key, issues and
  stores a tamper-evident completion record on a pass, and returns it with the
  `ONTRAK-…` code `/verify` accepts. See `docs/classroom-completion.md`; a bad body names
  every problem, and a failing lesson issues nothing.

## 2.0.0 — 2026-10-24

The family re-baseline. Everything shipped to date — the simulators and grading,
real bash drivers, the ported lab, SSO/SCIM/LTI, the public API and webhooks,
certificates and the cohort packet, the learning loop and the localization
mechanism — is now **2.0.0**, and the roadmap versions the next work as 2.1
(authoring at scale), 2.2 (assessment depth), 2.3 (content/locales), 3.0
(enterprise) and 4.0 (open credentials). No code changed in this release; the
version and the roadmap move so all nine products share one comparable line. See
[ROADMAP.md](ROADMAP.md) and [docs/portfolio-roadmap-v2.md](docs/portfolio-roadmap-v2.md).

## 0.2.0 — 2026-10-19

A family release-train bump: this product's code is unchanged in this release, and
the version moves so the seven names carry one comparable line. The work behind it
is in the shared surfaces these products sit on — the Engineer add-on and its
credit ledger, G0DM0D3, Genie's trusted-actor path, and the Network names that
front them (`re.ontrak.innotel.us`, `uc.genie.innotel.us`).

the training range: scenarios, sessions, the range console

## 0.1.0

The product as it first shipped.
