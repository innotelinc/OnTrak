/**
 * OnTrak Engineer — an analysis that leaves the building.
 *
 * The analysis lived where it was produced: in the console, under a session, on a
 * deployment whose database is the only record that the work happened. That is
 * fine for reading and useless for the two things an analysis is actually for —
 * handing it to somebody who was not there, and being able to show later that it
 * is the thing that was produced.
 *
 * So an analysis exports as the family's assurance packet: the same canonical JSON,
 * the same two SHA-256 digests, the same HMAC-SHA256 signature over the content
 * digest that Tix and Sentinel already emit. The verifier in `scripts/verify-packet.ts`
 * reads this document with a key and nothing else, which is the whole point: a
 * packet that needs the console to check it is a packet that only proves itself to
 * the machine that wrote it.
 *
 * WHAT IS IN THE DIGESTS, AND WHY THE SPLIT MATTERS
 * ------------------------------------------------
 * The envelope digests *content* (everything but the timestamps, the digests and
 * the signature), and a second time over the *record* — content minus `audit`. For
 * an analysis the record is the claim (project, agent, model, the credit, the
 * report, the artifact hashes) and `audit` is the tool transcript that led to it.
 * A transcript is long, incidental and full of tool noise; the record is the part a
 * reviewer attests to. Keeping them apart is what lets somebody re-read a transcript
 * without silently changing what the report claims to be:
 *
 *   * editing the report, an artifact hash, the model or the credit fails the
 *     signature (the content no longer matches the content digest);
 *   * editing a transcript alone leaves the record intact and still fails the
 *     signature — the transcript is content, not decoration;
 *   * editing the record *and* recomputing both digests still fails the signature,
 *     because the signature is over the content digest and the key is not in the
 *     file.
 *
 * Artifacts are named by path and hashed, never embedded: a packet that carried the
 * binaries would be a packet nobody can mail, and a hash is what a reviewer needs to
 * check the copy they already have.
 */

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** The shared assurance-packet format version — the same one Tix and Sentinel ship. */
export const PACKET_VERSION = "1.0";

/** This product's subject, so the family verifier can name what it is reading. */
export const PACKET_KIND = "ontrak-engineer-analysis";

/** The one algorithm the family's packets are signed with. */
export const ALGORITHM = "HMAC-SHA256";

export interface ArtifactInput {
  /** A path relative to the analysed project; never absolute, never above it. */
  path: string;
  content: string | Uint8Array;
}

export interface ArtifactHash {
  path: string;
  bytes: number;
  sha256: string;
}

export interface AnalysisInput {
  /** What was analysed: an application name, a build id, whatever the project is called. */
  project: string;
  /** The answer itself — what the analyst concluded. */
  report: string;
  /** The tool calls behind the report. Long by nature; excluded from the record digest. */
  transcript?: string;
  artifacts?: readonly ArtifactInput[];
  /** Who asked. The address the console verified, not a name typed into a field. */
  agent?: string;
  /** The model that produced the report, and the chain it came from when known. */
  model?: string;
  /** The control plane's charge reference, so the packet names the work that was paid for. */
  credit?: string | null;
  generatedAt?: string;
}

export interface AnalysisPacket {
  packet: typeof PACKET_KIND;
  version: string;
  project: string;
  agent: string;
  model: string;
  credit: string | null;
  report: string;
  artifacts: ArtifactHash[];
  audit: { transcript: string };
  generatedAt: string;
  contentHash: string;
  recordHash: string;
  algorithm: string;
  signature: string;
}

export type SignFn = (payload: string) => string;

export type VerifyResult = { ok: true; contentHash: string } | { ok: false; reason: string };

/**
 * The canonical bytes this format digests: keys sorted, arrays in order, `undefined`
 * members dropped. Byte-for-byte the same rule Tix's and Sentinel's builders follow
 * and the family verifier re-implements, because a digest over different bytes is a
 * different document.
 */
export function stableStringify(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
  return `{${entries.join(",")}}`;
}

export const sha256 = (input: string | Uint8Array): string =>
  createHash("sha256").update(input).digest("hex");

export const hmac = (input: string, key: string): string =>
  createHmac("sha256", key).update(input).digest("hex");

/** A signer over one deployment's key, so a caller never holds the digest logic. */
export function signWith(key: string): SignFn {
  if (typeof key !== "string" || key === "") throw new Error("a packet needs a signing key");
  return (payload: string) => hmac(payload, key);
}

/**
 * A path a packet is allowed to name.
 *
 * Refused rather than repaired: an absolute path names a file on *this* machine, and
 * one that climbs (`..`) names something outside the project — neither is an artifact
 * of the analysis, and a packet that included one would leak a layout while claiming
 * to describe a build.
 */
export function artifactPath(raw: string): string {
  const cleaned = String(raw ?? "").trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (cleaned === "") throw new Error("an artifact needs a path");
  if (cleaned.startsWith("/") || /^[A-Za-z]:\//.test(cleaned)) {
    throw new Error(`artifact ${raw}: an absolute path is not part of the project`);
  }
  if (cleaned.split("/").includes("..")) {
    throw new Error(`artifact ${raw}: a path outside the project is not evidence`);
  }
  if (/[\u0000-\u001f\u007f]/.test(cleaned)) {
    throw new Error(`artifact ${raw}: control characters are not a path`);
  }
  return cleaned;
}

/** Hash one artifact. The content is read, digested and dropped. */
export function hashArtifact(input: ArtifactInput): ArtifactHash {
  const path = artifactPath(input.path);
  const body = typeof input.content === "string" ? Buffer.from(input.content, "utf8") : input.content;
  return { path, bytes: body.byteLength, sha256: sha256(body) };
}

/**
 * Build and sign the packet.
 *
 * `generatedAt` is caller-supplied (or now) because a test that cannot pin the clock
 * cannot assert a digest, and because an export re-generated from a stored analysis
 * should carry the analysis's own instant rather than the moment somebody clicked.
 */
export function buildAnalysisPacket(input: AnalysisInput, sign: SignFn): AnalysisPacket {
  const project = String(input.project ?? "").trim();
  if (project === "") throw new Error("an analysis packet needs a project");
  const report = String(input.report ?? "").trim();
  if (report === "") throw new Error("an analysis packet needs a report — an empty one proves nothing");

  const hashes = (input.artifacts ?? []).map(hashArtifact).sort((a, b) => a.path.localeCompare(b.path));
  const seen = new Set<string>();
  for (const artifact of hashes) {
    if (seen.has(artifact.path)) throw new Error(`artifact ${artifact.path}: named twice`);
    seen.add(artifact.path);
  }

  const content: Omit<
    AnalysisPacket,
    "generatedAt" | "contentHash" | "recordHash" | "algorithm" | "signature"
  > = {
    packet: PACKET_KIND,
    version: PACKET_VERSION,
    project,
    agent: String(input.agent ?? "").trim(),
    model: String(input.model ?? "").trim(),
    credit: input.credit === undefined || input.credit === null ? null : String(input.credit),
    report,
    artifacts: hashes,
    audit: { transcript: String(input.transcript ?? "") },
  };
  // The transcript is content but not record — see the note at the top of the file
  // for what that split buys a reviewer.
  const { audit: transcript, ...record } = content;
  void transcript;

  const contentHash = sha256(stableStringify(content));
  return {
    ...content,
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    contentHash,
    recordHash: sha256(stableStringify(record)),
    algorithm: ALGORITHM,
    signature: sign(contentHash),
  };
}

function sameDigest(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Verify a packet with nothing but the file and a key — no database, no session, no
 * clock. The same three assertions the family verifier makes, in the same order, so a
 * packet this module accepts is a packet that tool accepts.
 */
export function verifyAnalysisPacket(value: unknown, key: string): VerifyResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, reason: "that is not an assurance packet (expected a JSON object)" };
  }
  const packet = value as Record<string, unknown>;
  if (packet.packet !== PACKET_KIND) {
    return { ok: false, reason: `that is not an OnTrak Engineer analysis packet (kind ${String(packet.packet)})` };
  }
  if (typeof key !== "string" || key === "") {
    return { ok: false, reason: "verification needs the deployment's key" };
  }
  const { generatedAt, contentHash, recordHash, signature, algorithm, ...content } = packet;
  void generatedAt;
  if (typeof contentHash !== "string" || typeof recordHash !== "string" || typeof signature !== "string") {
    return { ok: false, reason: "that document is not shaped like an assurance packet" };
  }
  const { audit, ...record } = content;
  void audit;
  if (sha256(stableStringify(content)) !== contentHash) {
    return { ok: false, reason: "the packet contents do not match its content hash" };
  }
  if (sha256(stableStringify(record)) !== recordHash) {
    return { ok: false, reason: "the analysis record does not match its record hash" };
  }
  if (algorithm !== ALGORITHM) {
    return { ok: false, reason: `unknown signature algorithm "${String(algorithm)}"` };
  }
  if (!sameDigest(hmac(contentHash, key), signature)) {
    return { ok: false, reason: "the signature does not match this deployment's key" };
  }
  return { ok: true, contentHash };
}
