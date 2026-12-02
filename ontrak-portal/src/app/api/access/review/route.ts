import { NextResponse } from "next/server";

import { appendAudit, reviewBlocker, reviewRecord } from "@/lib/access-requests";
import { readSession } from "@/lib/session";

/**
 * Record an access review — a confirm or a withdraw.
 *
 * The administrator is the session's role, not the body's, and the record says
 * `appliedRoleChange: false` because the role itself is changed by the product that
 * owns it. Nothing here grants or removes access; it makes the decision auditable.
 */
export async function POST(request: Request) {
  const session = await readSession();
  if (!session) {
    return NextResponse.json({ error: "sign in before reviewing access" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const draft = {
    actorEmail: session.email,
    actorRole: session.role,
    subjectEmail: String(body.subjectEmail ?? ""),
    role: body.role,
    decision: body.decision,
    note: body.note,
  };
  const blocked = reviewBlocker(draft);
  if (blocked !== null) {
    return NextResponse.json({ error: blocked }, { status: blocked.startsWith("only an administrator") ? 403 : 400 });
  }

  try {
    return NextResponse.json({ ok: true, record: appendAudit(reviewRecord(draft)) }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: `the record could not be written: ${(error as Error).message}` },
      { status: 503 },
    );
  }
}
