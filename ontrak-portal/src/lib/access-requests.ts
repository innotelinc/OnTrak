/**
 * The portal as the place an access question starts.
 *
 * The front door could tell somebody they had no access and nothing else: their
 * only route was to find an administrator and email them, which left no record of
 * the ask and no way to answer "who decided this, and when".
 *
 * Two moves, both recorded:
 *
 *   * **A request** names the product, the role wanted and a reason. The reason is
 *     required because it is the only thing that makes the request answerable
 *     without going back to the person.
 *   * **A review** is an administrator confirming or withdrawing a role for somebody
 *     else. It is recorded with the administrator's name, and it is deliberately
 *     *not* applied here: the product that owns a role changes it (Sync for a local
 *     role, Cerulean for a mapped group). A portal that wrote roles would be a second
 *     authority for the same fact, and the two would disagree the morning a group
 *     changed.
 *
 * WHY A FILE AND NOT A TABLE
 * --------------------------
 * This portal is deliberately stateless: one signed cookie, no tables, nothing to
 * disagree with the products behind it. An append-only audit file keeps that true —
 * it records decisions, it does not authorise anything, and losing it costs the
 * history of the asks rather than anyone's access. Reading tolerates a torn last
 * line, because a container killed mid-append is the normal case rather than a
 * corrupted log.
 */

import fs from "node:fs";
import path from "node:path";

import { canOpen, isRole, product, type Role } from "./portal-rules";

/** Where the record lives when the deployment says nothing. */
export const DEFAULT_AUDIT_PATH = "/var/lib/ontrak-portal/access-audit.jsonl";

/** How short a reason may be before it stops being one. */
export const MIN_REASON = 10;

/** How much of a reason is kept. */
export const MAX_REASON = 1_000;

export type Decision = "confirm" | "withdraw";

export type AuditKind = "access.request" | "access.confirm" | "access.withdraw";

export interface AuditRow {
  kind: AuditKind;
  at: string;
  /** The person who acted: the requester, or the administrator reviewing. */
  actor: string;
  /** Whose access is being asked about; absent on a request, which is about the actor. */
  subject?: string;
  role: Role;
  product?: string;
  reason?: string;
  note?: string;
  /**
   * Always false, and written down so an auditor can check the claim rather than
   * take it: the portal recorded a decision and changed no role.
   */
  appliedRoleChange: false;
}

export interface RequestDraft {
  email: string;
  product: unknown;
  role: unknown;
  reason: unknown;
  /** The role the person already holds, so a request for what they have is refused. */
  held: Role;
}

export interface ReviewDraft {
  actorEmail: string;
  actorRole: Role;
  subjectEmail: string;
  role: unknown;
  decision: unknown;
  note?: unknown;
}

export function accessAuditPath(env: Record<string, string | undefined> = process.env): string {
  const raw = String(env.ONTRAK_ACCESS_AUDIT ?? "").trim();
  return raw === "" ? DEFAULT_AUDIT_PATH : raw;
}

/** One line, no control characters: the record has to stay one line per decision. */
function oneLine(value: unknown, limit: number): string {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, limit);
}

/**
 * Why this request cannot be filed, or null when it can.
 *
 * Every refusal is stated as a sentence the person can act on: "you already have
 * that product" is a different problem from "say a little more about why".
 */
export function requestBlocker(draft: RequestDraft): string | null {
  const email = String(draft.email ?? "").trim();
  if (email === "") return "a request needs the address it comes from";

  const entry = product(String(draft.product ?? ""));
  if (entry === null) return "that is not a product this portal fronts";

  if (!isRole(draft.role)) return "a request must name the role it is for";
  if (canOpen(draft.held, entry.key)) {
    return `you already have access to ${entry.name}`;
  }

  const reason = oneLine(draft.reason, MAX_REASON + 1);
  if (reason.length < MIN_REASON) {
    return `say a little more about why — at least ${MIN_REASON} characters`;
  }
  if (reason.length > MAX_REASON) {
    return `that reason is longer than ${MAX_REASON} characters`;
  }
  return null;
}

/** The record for a filed request. Throws if the draft would have been refused. */
export function requestRecord(draft: RequestDraft, now: Date = new Date()): AuditRow {
  const blocked = requestBlocker(draft);
  if (blocked !== null) throw new Error(blocked);
  const entry = product(String(draft.product));
  return {
    kind: "access.request",
    at: now.toISOString(),
    actor: String(draft.email).trim().toLowerCase(),
    role: draft.role as Role,
    product: entry === null ? String(draft.product) : entry.key,
    reason: oneLine(draft.reason, MAX_REASON),
    appliedRoleChange: false,
  };
}

/**
 * Why this review cannot be recorded, or null when it can.
 *
 * Only an administrator reviews, nobody reviews their own access, and withdrawing
 * somebody's access needs a sentence saying why — the person losing it will read
 * that note, and "no reason given" is not an answer they can act on.
 */
export function reviewBlocker(draft: ReviewDraft): string | null {
  const actor = String(draft.actorEmail ?? "").trim().toLowerCase();
  const subject = String(draft.subjectEmail ?? "").trim().toLowerCase();
  if (actor === "") return "a review needs the administrator it came from";
  if (subject === "") return "a review needs the person it is about";
  if (draft.actorRole !== "ADMIN") return "only an administrator may review access";
  if (actor === subject) return "an administrator cannot review their own access";

  if (!isRole(draft.role)) return "a review must name the role it is about";
  const decision = String(draft.decision ?? "").trim();
  if (decision !== "confirm" && decision !== "withdraw") {
    return "a review is either a confirm or a withdraw";
  }
  const note = oneLine(draft.note, MAX_REASON);
  if (decision === "withdraw" && note.length === 0) {
    return "withdrawing access needs a note the person can read";
  }
  return null;
}

/** The record for a completed review. Throws if the draft would have been refused. */
export function reviewRecord(draft: ReviewDraft, now: Date = new Date()): AuditRow {
  const blocked = reviewBlocker(draft);
  if (blocked !== null) throw new Error(blocked);
  const decision = String(draft.decision) as Decision;
  const note = oneLine(draft.note, MAX_REASON);
  return {
    kind: decision === "confirm" ? "access.confirm" : "access.withdraw",
    at: now.toISOString(),
    actor: String(draft.actorEmail).trim().toLowerCase(),
    subject: String(draft.subjectEmail).trim().toLowerCase(),
    role: draft.role as Role,
    ...(note === "" ? {} : { note }),
    appliedRoleChange: false,
  };
}

/** Append one decision. Creates the directory on first use. */
export function appendAudit(row: AuditRow, file: string = accessAuditPath()): AuditRow {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(row)}\n`, { mode: 0o600 });
  return row;
}

/** Every record the file can read, oldest first. Malformed lines are skipped. */
export function readAudit(file: string = accessAuditPath()): AuditRow[] {
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const rows: AuditRow[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") continue;
    try {
      const row = JSON.parse(trimmed) as AuditRow;
      if (row && typeof row === "object" && typeof row.kind === "string" && typeof row.actor === "string") {
        rows.push(row);
      }
    } catch {
      // A torn line is a write that did not finish, not a reason to lose the rest.
    }
  }
  return rows;
}
