/**
 * A run is a thing you can find again.
 *
 * G0DM0D3 could tell you what a run cost while it was streaming and nothing at
 * all afterwards: the ledger in the control plane remembers money, the browser tab
 * remembers the answer, and closing the tab lost the rest. That is fine for a chat
 * and wrong for a product billed per run — "what did I do last week, with which
 * model, and what did it cost me" is a question a customer asks and this app could
 * not answer.
 *
 * So every run that reached a decision is appended to one file, and reading it
 * back is a filter. Three decisions worth naming:
 *
 *   * **One line per run, append-only.** A JSON object per line rather than a
 *     database, because this is a single-writer, single-reader record that has to
 *     survive a container restart with no migration step. A half-written last line
 *     (the process died mid-append) is skipped rather than allowed to poison the
 *     file, which is why reading tolerates a malformed line instead of failing.
 *   * **A run belongs to the person who paid for it.** `listRuns` and `findRun`
 *     both filter on the caller's address. Someone else's run id reads as absent
 *     rather than as forbidden: the id is not a secret worth leaking the existence
 *     of, and there is nothing to do with the knowledge that it exists.
 *   * **The prompt is recorded, capped.** It is the person's own text and the thing
 *     they search by, so it is kept — truncated to `MAX_PROMPT` characters, because
 *     a paste of a whole repository is not a prompt and should not make the file
 *     unbounded. Control characters are replaced so one entry stays one line.
 *
 * Writing history must never be able to fail a run that already succeeded, so the
 * caller (`app.js`) logs a write failure and carries on; `recordRun` itself throws,
 * because a function that quietly did nothing is a function whose tests assert
 * nothing.
 */

import fs from "node:fs";
import path from "node:path";

/** Where runs are kept when the deployment says nothing. */
export const DEFAULT_HISTORY_PATH = "/var/lib/g0dm0d3/runs.jsonl";

/** How much of a prompt is kept. Long enough for a real question, bounded enough
 *  that a pasted file cannot make one line megabytes. */
export const MAX_PROMPT = 4_000;

/** How many artifacts one run may name. */
const MAX_ARTIFACTS = 50;

/** The most rows one list request will return, so a week of runs cannot ask the
 *  server to serialise a file's worth of rows into a response. */
export const MAX_LIST = 200;

/** The outcomes a run can end in, and what each one means. */
export const STATUSES = Object.freeze([
  "ran",          // bytes reached the browser
  "stream_failed", // bytes reached the browser, then the stream died
  "refused",      // Genie answered and said no — refunded
  "unavailable",  // Genie could not be reached — refunded
  "denied",       // this app refused before Genie was asked (credits, plan, input)
]);

export function historyPath(env = process.env) {
  const raw = String(env.G0DM0D3_RUN_HISTORY ?? "").trim();
  return raw === "" ? DEFAULT_HISTORY_PATH : raw;
}

/**
 * One line's worth of a run, normalised.
 *
 * Throws rather than recording a row without an owner or an id: a run nobody can
 * attribute is not history, it is noise that would appear in every list.
 */
export function buildEntry({
  email,
  runId,
  prompt = "",
  model = "",
  status = "ran",
  credits = 0,
  balance = null,
  startedAt,
  finishedAt,
  bytes = 0,
  artifacts = [],
  sessionId = "",
  detail = "",
}) {
  const owner = String(email ?? "").trim();
  if (owner === "") throw new Error("a run needs the address it belongs to");
  const id = String(runId ?? "").trim();
  if (id === "") throw new Error("a run needs its id");

  const started = Number(startedAt);
  const finished = Number(finishedAt ?? Date.now());
  if (!Number.isFinite(started) || !Number.isFinite(finished) || finished < started) {
    throw new Error("a run needs a start and an end, in that order");
  }

  return {
    email: owner,
    runId: id,
    prompt: oneLine(prompt, MAX_PROMPT),
    model: oneLine(model, 120),
    status: STATUSES.includes(status) ? status : "ran",
    credits: Math.max(0, Number(credits) || 0),
    balance: balance === null || balance === undefined ? null : Number(balance) || 0,
    startedAt: new Date(started).toISOString(),
    finishedAt: new Date(finished).toISOString(),
    durationMs: finished - started,
    bytes: Math.max(0, Number(bytes) || 0),
    // Artifacts are whatever the caller says the run produced (paths, gists). This
    // app only sees a stream of text, so it records the claim rather than inventing
    // one — an empty list is honest, a guessed list is not.
    artifacts: (Array.isArray(artifacts) ? artifacts : [])
      .map((entry) => oneLine(entry, 400))
      .filter((entry) => entry !== "")
      .slice(0, MAX_ARTIFACTS),
    sessionId: oneLine(sessionId, 200),
    detail: oneLine(detail, 300),
  };
}

function oneLine(value, limit) {
  return String(value ?? "")
    // Everything after the first line break would break the "one JSON object per
    // line" file, and a control character in a prompt is never worth keeping.
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, limit);
}

/** Append one run. Creates the directory on first use. */
export function recordRun(entry, { file = DEFAULT_HISTORY_PATH } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
  return entry;
}

/**
 * Every run this file can read, newest first.
 *
 * Exported for `findRun` and for the tests; both read the same way. A malformed
 * line is skipped, never fatal: the last line of a file whose writer was killed is
 * the normal case in a container, not a corrupted record.
 */
export function readAll({ file = DEFAULT_HISTORY_PATH } = {}) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  const runs = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    try {
      const row = JSON.parse(trimmed);
      if (row && typeof row === "object" && typeof row.email === "string" && typeof row.runId === "string") {
        runs.push(row);
      }
    } catch {
      // A torn line is somebody's half-finished write, not a reason to lose the
      // four hundred runs before it.
    }
  }
  return runs;
}

/**
 * One person's runs, newest first.
 *
 * `limit` is clamped rather than trusted, and `since` is an ISO instant used as an
 * exclusive lower bound so "this week" is expressible without a second file.
 */
export function listRuns(email, { file = DEFAULT_HISTORY_PATH, limit = 50, since = "" } = {}) {
  const owner = String(email ?? "").trim();
  if (owner === "") return [];
  const bound = String(since ?? "").trim();
  const cap = Math.min(Math.max(Number(limit) || 50, 1), MAX_LIST);
  return readAll({ file })
    .filter((row) => row.email === owner)
    .filter((row) => bound === "" || String(row.startedAt ?? "") > bound)
    .sort((a, b) => String(b.startedAt ?? "").localeCompare(String(a.startedAt ?? "")))
    .slice(0, cap);
}

/**
 * One run, if this person owns it.
 *
 * Another person's id is `null`, not an error — see the note at the top of this
 * file about why absence is the right answer.
 */
export function findRun(email, runId, { file = DEFAULT_HISTORY_PATH } = {}) {
  const owner = String(email ?? "").trim();
  const id = String(runId ?? "").trim();
  if (owner === "" || id === "") return null;
  return readAll({ file }).find((row) => row.email === owner && row.runId === id) ?? null;
}
