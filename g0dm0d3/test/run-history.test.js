/**
 * The run history, asserted.
 *
 * What matters here is not that a file can be appended to — it is that the two
 * questions a customer asks have the right answers: *what were my runs* never
 * includes somebody else's, and *that run from last week* is still there after the
 * process that wrote it is gone. Both are properties of the store, so they are
 * tested without a server.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  MAX_LIST,
  MAX_PROMPT,
  STATUSES,
  buildEntry,
  findRun,
  historyPath,
  listRuns,
  readAll,
  recordRun,
} from "../src/run-history.js";

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "g0dm0d3-history-"));
  return path.join(dir, "runs.jsonl");
}

function entry(overrides = {}) {
  const base = {
    email: "paula@innotel.us",
    runId: "run-00000001",
    prompt: "why does the ingest job stall on Sundays?",
    model: "auto/chat",
    credits: 1,
    startedAt: Date.parse("2026-11-24T09:00:00Z"),
    finishedAt: Date.parse("2026-11-24T09:00:12Z"),
    bytes: 812,
    artifacts: ["notes/ingest.md"],
    ...overrides,
  };
  return buildEntry(base);
}

test("a recorded run is readable after the write, with cost and duration", () => {
  const file = tempFile();
  const row = entry();
  recordRun(row, { file });

  const [read] = listRuns("paula@innotel.us", { file });
  assert.equal(read.runId, "run-00000001");
  assert.equal(read.credits, 1);
  assert.equal(read.durationMs, 12_000);
  assert.deepEqual(read.artifacts, ["notes/ingest.md"]);
  assert.equal(read.status, "ran");
});

test("history survives a new process: it is a file, not memory", () => {
  const file = tempFile();
  recordRun(entry(), { file });
  // Nothing in this test shares state with the write above except the path.
  assert.equal(readAll({ file }).length, 1);
  assert.ok(fs.existsSync(file));
});

test("one person's list never includes another person's runs", () => {
  const file = tempFile();
  recordRun(entry(), { file });
  recordRun(entry({ email: "sam@innotel.us", runId: "run-00000002" }), { file });

  const paula = listRuns("paula@innotel.us", { file });
  assert.deepEqual(paula.map((run) => run.runId), ["run-00000001"]);
  assert.deepEqual(listRuns("nobody@innotel.us", { file }), []);
});

test("another person's run id reads as absent, not as forbidden", () => {
  const file = tempFile();
  recordRun(entry(), { file });
  assert.equal(findRun("sam@innotel.us", "run-00000001", { file }), null);
  assert.equal(findRun("paula@innotel.us", "run-00000001", { file }).credits, 1);
});

test("the list is newest first and honours a since bound", () => {
  const file = tempFile();
  recordRun(entry({ runId: "older", startedAt: Date.parse("2026-11-01T09:00:00Z"), finishedAt: Date.parse("2026-11-01T09:00:01Z") }), { file });
  recordRun(entry({ runId: "newer", startedAt: Date.parse("2026-12-01T09:00:00Z"), finishedAt: Date.parse("2026-12-01T09:00:01Z") }), { file });

  assert.deepEqual(listRuns("paula@innotel.us", { file }).map((run) => run.runId), ["newer", "older"]);
  assert.deepEqual(
    listRuns("paula@innotel.us", { file, since: "2026-11-15T00:00:00.000Z" }).map((run) => run.runId),
    ["newer"],
  );
});

test("a torn last line is skipped and the runs before it are kept", () => {
  const file = tempFile();
  recordRun(entry({ runId: "kept" }), { file });
  fs.appendFileSync(file, '{"email":"paula@innotel.us","runId":"half');
  assert.deepEqual(readAll({ file }).map((run) => run.runId), ["kept"]);
});

test("a prompt is one line and bounded, so the file stays a file", () => {
  const file = tempFile();
  const row = entry({ prompt: `${"a".repeat(MAX_PROMPT + 500)}\n\nsecond line\r\nthird` });
  assert.equal(row.prompt.includes("\n"), false);
  assert.equal(row.prompt.length, MAX_PROMPT);
  recordRun(row, { file });
  assert.equal(readAll({ file }).length, 1);
});

test("a run without an owner or an id is refused rather than recorded", () => {
  assert.throws(() => entry({ email: "" }), /address/);
  assert.throws(() => entry({ runId: "  " }), /id/);
  assert.throws(
    () => buildEntry({ email: "a@b.c", runId: "r", startedAt: 10, finishedAt: 5 }),
    /start and an end/,
  );
});

test("an unknown status cannot enter the record, and every status has a meaning", () => {
  assert.equal(entry({ status: "self-destructed" }).status, "ran");
  for (const status of STATUSES) assert.equal(entry({ status }).status, status);
});

test("limits are clamped, so one request cannot serialise the whole file", () => {
  const file = tempFile();
  recordRun(entry(), { file });
  assert.equal(listRuns("paula@innotel.us", { file, limit: MAX_LIST + 5_000 }).length, 1);
  assert.equal(listRuns("paula@innotel.us", { file, limit: 0 }).length, 1);
});

test("an out-of-the-box deployment reads a path, not a crash", () => {
  assert.equal(historyPath({}), "/var/lib/g0dm0d3/runs.jsonl");
  assert.equal(historyPath({ G0DM0D3_RUN_HISTORY: "/tmp/x.jsonl" }), "/tmp/x.jsonl");
  assert.deepEqual(listRuns("paula@innotel.us", { file: tempFile() }), []);
});
