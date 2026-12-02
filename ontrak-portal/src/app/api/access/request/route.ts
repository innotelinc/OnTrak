import { NextResponse } from "next/server";

import { appendAudit, requestBlocker, requestRecord } from "@/lib/access-requests";
import { readSession } from "@/lib/session";

/**
 * File an access request.
 *
 * The address is the session's, never the body's: a request that named its own
 * requester would be a way to ask for access in somebody else's name. The rest is a
 * form, so every answer is a stated refusal rather than a 500.
 */
export async function POST(request: Request) {
  const session = await readSession();
  if (!session) {
    return NextResponse.json({ error: "sign in before asking for access" }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const draft = {
    email: session.email,
    product: body.product,
    role: body.role,
    reason: body.reason,
    held: session.role,
  };
  const blocked = requestBlocker(draft);
  if (blocked !== null) {
    return NextResponse.json({ error: blocked }, { status: 400 });
  }

  try {
    return NextResponse.json({ ok: true, record: appendAudit(requestRecord(draft)) }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: `the record could not be written: ${(error as Error).message}` },
      { status: 503 },
    );
  }
}
