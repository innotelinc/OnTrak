/**
 * The access questions, asserted.
 *
 * The failures worth catching here are the ones a person would experience as the
 * portal deciding something it was not asked to decide: a request filed for a
 * product they already have, a non-administrator reviewing access, an administrator
 * reviewing their own, and — the one that matters most — a record that implies the
 * portal changed a role when it did not.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

import {
  MAX_REASON,
  MIN_REASON,
  accessAuditPath,
  appendAudit,
  readAudit,
  requestBlocker,
  requestRecord,
  reviewBlocker,
  reviewRecord,
} from "../src/lib/access-requests";

function auditFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "portal-access-"));
  return path.join(dir, "audit.jsonl");
}

const AT = new Date("2026-12-02T11:00:00.000Z");

function request(overrides: Record<string, unknown> = {}) {
  return {
    email: "paula@innotel.us",
    product: "tix",
    role: "TECHNICIAN" as const,
    reason: "I am picking up the service desk rota in January.",
    held: "STUDENT" as const,
    ...overrides,
  };
}

test("a person asks from the tile that declined them, and the row names them", () => {
  const draft = request();
  assert.equal(requestBlocker(draft), null);
  const row = requestRecord(draft, AT);
  assert.equal(row.kind, "access.request");
  assert.equal(row.actor, "paula@innotel.us");
  assert.equal(row.product, "tix");
  assert.equal(row.role, "TECHNICIAN");
  assert.equal(row.at, AT.toISOString());
  assert.equal(row.appliedRoleChange, false, "the portal never changes a role");
  assert.match(String(row.reason), /service desk rota/);
});

test("asking for something you already have is refused, not recorded", () => {
  const blocked = requestBlocker(request({ product: "its", held: "INSTRUCTOR" }));
  assert.match(String(blocked), /already have access to/);
  assert.throws(() => requestRecord(request({ product: "its", held: "INSTRUCTOR" })), /already have/);
});

test("a product the portal does not front cannot be requested", () => {
  assert.match(String(requestBlocker(request({ product: "not-a-product" }))), /not a product/);
});

test("a role has to be one of the family's roles", () => {
  assert.match(String(requestBlocker(request({ role: "SUPERUSER" }))), /role/);
  assert.match(String(requestBlocker(request({ role: "" }))), /role/);
});

test("a reason is required, has a floor, and is bounded", () => {
  assert.match(String(requestBlocker(request({ reason: "need it" }))), new RegExp(`at least ${MIN_REASON}`));
  // The boundary is exact: the longest reason the form allows is filed, one more
  // character is refused rather than silently cut down to fit.
  assert.equal(requestBlocker(request({ reason: "x".repeat(MAX_REASON) })), null);
  assert.match(String(requestBlocker(request({ reason: "x".repeat(MAX_REASON + 1) }))), /longer than/);
  const row = requestRecord(request({ reason: `${"a".repeat(MAX_REASON - 30)}\n\nand the rest` }));
  assert.equal(String(row.reason).includes("\n"), false, "one decision is one line");
  assert.ok(String(row.reason).length <= MAX_REASON);
});

test("an administrator confirms somebody else's role and it is recorded, not applied", () => {
  const draft = {
    actorEmail: "admin@innotel.us",
    actorRole: "ADMIN" as const,
    subjectEmail: "paula@innotel.us",
    role: "TECHNICIAN",
    decision: "confirm",
    note: "on the rota from January",
  };
  assert.equal(reviewBlocker(draft), null);
  const row = reviewRecord(draft, AT);
  assert.equal(row.kind, "access.confirm");
  assert.equal(row.actor, "admin@innotel.us");
  assert.equal(row.subject, "paula@innotel.us");
  assert.equal(row.appliedRoleChange, false);
});

test("only an administrator reviews, and nobody reviews their own access", () => {
  const base = {
    actorEmail: "admin@innotel.us",
    actorRole: "ADMIN" as const,
    subjectEmail: "paula@innotel.us",
    role: "TECHNICIAN",
    decision: "confirm",
  };
  assert.match(String(reviewBlocker({ ...base, actorRole: "SYSADMIN" })), /only an administrator/);
  assert.match(
    String(reviewBlocker({ ...base, subjectEmail: "ADMIN@innotel.us" })),
    /cannot review their own access/,
  );
});

test("a withdrawal needs a note, and a bad decision is refused", () => {
  const base = {
    actorEmail: "admin@innotel.us",
    actorRole: "ADMIN" as const,
    subjectEmail: "paula@innotel.us",
    role: "TECHNICIAN",
  };
  assert.match(String(reviewBlocker({ ...base, decision: "withdraw" })), /needs a note/);
  assert.match(String(reviewBlocker({ ...base, decision: "maybe" })), /confirm or a withdraw/);
  const row = reviewRecord({ ...base, decision: "withdraw", note: "left the team" }, AT);
  assert.equal(row.kind, "access.withdraw");
});

test("the record is append-only, readable back, and survives a torn last line", () => {
  const file = auditFile();
  appendAudit(requestRecord(request(), AT), file);
  appendAudit(
    reviewRecord(
      {
        actorEmail: "admin@innotel.us",
        actorRole: "ADMIN",
        subjectEmail: "paula@innotel.us",
        role: "TECHNICIAN",
        decision: "confirm",
      },
      AT,
    ),
    file,
  );
  fs.appendFileSync(file, '{"kind":"access.request","actor":"half');
  const rows = readAudit(file);
  assert.deepEqual(rows.map((row) => row.kind), ["access.request", "access.confirm"]);
});

test("an unconfigured deployment reads a path, not a crash", () => {
  assert.equal(accessAuditPath({}), "/var/lib/ontrak-portal/access-audit.jsonl");
  assert.equal(accessAuditPath({ ONTRAK_ACCESS_AUDIT: "/tmp/a.jsonl" }), "/tmp/a.jsonl");
  assert.deepEqual(readAudit(auditFile()), []);
});
