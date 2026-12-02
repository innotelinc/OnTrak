import Link from "next/link";
import { redirect } from "next/navigation";

import { requestBlocker, requestRecord, appendAudit } from "@/lib/access-requests";
import { portalConfig } from "@/lib/config";
import { canOpen, PRODUCTS, ROLES, type Role } from "@/lib/portal-rules";
import { readSession } from "@/lib/session";

/**
 * Ask for access, from the front door.
 *
 * This page exists because a tile a person cannot open used to be a dead end: the
 * only route was to find an administrator and email them, which left no record and
 * no way to answer "who asked, for what, and why". The products listed here are
 * exactly the ones their role does not cover — no hidden list, nothing to guess.
 *
 * Submitting writes the request to the audit record and nothing else. The portal
 * does not grant anything: OnTrak Sync owns a local role and Cerulean owns a mapped
 * one, and a second authority for the same fact is how the two end up disagreeing.
 */

export const dynamic = "force-dynamic";

export default async function RequestAccessPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; error?: string }>;
}) {
  const session = await readSession();
  if (!session) redirect("/login");
  const { sent, error } = await searchParams;

  const closed = PRODUCTS.filter((entry) => !canOpen(session.role, entry.key));

  async function submit(formData: FormData) {
    "use server";
    const current = await readSession();
    if (!current) redirect("/login");

    const draft = {
      email: current.email,
      product: String(formData.get("product") ?? ""),
      role: String(formData.get("role") ?? ""),
      reason: String(formData.get("reason") ?? ""),
      held: current.role,
    };
    const blocked = requestBlocker(draft);
    if (blocked !== null) {
      redirect(`/request?error=${encodeURIComponent(blocked)}`);
    }
    try {
      appendAudit(requestRecord(draft));
    } catch (writeError) {
      redirect(`/request?error=${encodeURIComponent(`the record could not be written: ${(writeError as Error).message}`)}`);
    }
    redirect("/request?sent=1");
  }

  return (
    <main className="portal-page">
      <header className="portal-header">
        <div>
          <h1>Ask for access</h1>
          <p>
            Signed in as <strong>{session.email}</strong> with the {session.role} role.
            {" "}
            <Link href="/">Back to the dashboard</Link>.
          </p>
        </div>
      </header>

      {sent ? (
        <p className="portal-note" role="status">
          Your request is recorded. An administrator will confirm or withdraw the role,
          and the decision is recorded against their name.
        </p>
      ) : null}
      {error ? (
        <p className="portal-note portal-note-error" role="alert">
          {error}
        </p>
      ) : null}

      {closed.length === 0 ? (
        <p className="portal-note">Your role already covers every product this portal fronts.</p>
      ) : (
        <form action={submit} className="access-request-form">
          <label htmlFor="product">Which product?</label>
          <select id="product" name="product" defaultValue={closed[0]?.key ?? ""} required>
            {closed.map((entry) => (
              <option key={entry.key} value={entry.key}>
                {entry.name} — {entry.tagline}
              </option>
            ))}
          </select>

          <label htmlFor="role">Which role?</label>
          <select id="role" name="role" defaultValue={session.role} required>
            {ROLES.map((role: Role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>

          <label htmlFor="reason">Why?</label>
          <textarea
            id="reason"
            name="reason"
            rows={5}
            minLength={10}
            maxLength={1000}
            required
            placeholder="What you need to do, and why your current role does not cover it."
          />

          <button type="submit">Send the request</button>
        </form>
      )}

      <p className="portal-footnote">
        Portal base domain: {portalConfig().baseDomain}. The portal records the ask; it
        does not change your role.
      </p>
    </main>
  );
}
