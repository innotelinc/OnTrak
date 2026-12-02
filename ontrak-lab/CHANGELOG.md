# Changelog — OnTrak Lab

## 2.1.0 — 2026-12-02

**Microsoft products beyond Office.** Exchange Server, SQL Server, SharePoint and
Microsoft 365 Apps stop being "supply the media and work it out".

- A build recipe per product in `infra/windows/products/<id>/`: the media it needs
  (named by catalog entry), the unattended answer file or script, the ordered steps,
  and the probe that proves the build. Exchange uses `/mode:install` switches, SQL
  Server a `ConfigurationFile.ini`, SharePoint `config.xml` plus `psconfig`, and
  Microsoft 365 Apps the Office Deployment Tool's `configuration.xml`.
- The catalog's four entries move from `builder: manual` to `answer-file`, with
  `recipe: iso-unattended` (or `archive-unattended` for Click-to-Run media) and the
  validation that value needs.
- `ontrak/recipes.py` loads and validates recipes against the catalog and the shipped
  scenarios; `tests/test_recipes.py` covers the typo class that would otherwise cost a
  Windows install — a missing answer file, an entry still marked manual, a recipe with
  no graded scenario.
- Four graded scenarios: mail flow through a decommissioned relay, a database left in
  RESTORING with a dynamic TCP port, a site collection whose administrator is gone,
  and a desk that drifted to the Insider channel.

Next: 2.2 the cloud-identity tenant sandbox, 2.3 recording and review, 2.4 role-based
portals. See [docs/roadmap.md](docs/roadmap.md).

## 2.0.0 — 2026-10-24

The family re-baseline. The verified control plane, the Linux and Windows
templates, the golden-image pipeline, the Guacamole console, the ticket rubric, the
container stack and the one-command install are now **2.0.0**. Next: Microsoft
products beyond Office (2.1), a cloud-identity tenant sandbox (2.2), recording and
review (2.3), role-based portals (2.4), metrics (2.5), signed scenario packs (2.6),
a multi-host range (3.0) and federated ranges (4.0). No code changed in this
release. See [docs/roadmap.md](docs/roadmap.md).

## 0.2.0 — 2026-10-19

A family release-train bump: this deployment's own code is unchanged, and the
version moves so the lab is comparable with the six products it sits beside. The
Network still reaches it at `lab.ontrak.innotel.us`, which is the same name and the
same port it was published on before.

Deploying this release is the lab host's own job — this repository only carries its
tree (`ontrak-provision.py` deliberately does not deploy it).

## 0.1.0

The product as it first shipped.
