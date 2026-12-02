import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

/**
 * Engineer's evidence export, asserted.
 *
 * The point of a packet is that it survives leaving the machine: a reviewer with the
 * file and a key must be able to tell an intact analysis from an edited one, without
 * this product, its database or its console. So every case here is an edit — to the
 * report, the artifact hashes, the transcript, the record's own digests — and the
 * assertion is that the edit is caught for the reason it should be caught.
 */

import {
  ALGORITHM,
  PACKET_KIND,
  PACKET_VERSION,
  artifactPath,
  buildAnalysisPacket,
  hashArtifact,
  signWith,
  verifyAnalysisPacket,
} from "../engineer-packet.js";

const KEY = "engineer-packet-test-key";
const AT = "2026-12-02T10:00:00.000Z";

const stableOf = (value: unknown): string => {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableOf).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableOf(record[key])}`).join(",")}}`;
};
const sha256Of = (text: string): string => createHash("sha256").update(text).digest("hex");

function packet(overrides: Record<string, unknown> = {}) {
  return buildAnalysisPacket(
    {
      project: "monarch-web-1.4.2",
      report: "The update check runs in a worker and trusts the manifest's own signature.",
      transcript: "read_file build/main.js\nrun_command strings -n 8 build/main.js",
      artifacts: [
        { path: "build/main.js", content: "console.log('main')" },
        { path: "build/preload.js", content: "console.log('preload')" },
      ],
      agent: "paula@innotel.us",
      model: "auto/chat",
      credit: "charge-1234",
      generatedAt: AT,
      ...overrides,
    },
    signWith(KEY),
  );
}

test("an analysis exports and verifies with the file and the key alone", () => {
  const built = packet();
  const result = verifyAnalysisPacket(JSON.parse(JSON.stringify(built)), KEY);
  assert.equal(result.ok, true);
  assert.equal(built.packet, PACKET_KIND);
  assert.equal(built.version, PACKET_VERSION);
  assert.equal(built.algorithm, ALGORITHM);
  assert.equal(built.generatedAt, AT);

  // The claim, the identity that made it, and the work that was paid for are all in
  // the document — a packet that omitted any of them could not be used as evidence.
  assert.equal(built.project, "monarch-web-1.4.2");
  assert.equal(built.agent, "paula@innotel.us");
  assert.equal(built.credit, "charge-1234");
  assert.deepEqual(built.artifacts.map((entry) => entry.path), ["build/main.js", "build/preload.js"]);
  assert.equal(built.artifacts[0]?.bytes, "console.log('main')".length);
});

test("the same input at the same instant produces the same digests", () => {
  assert.equal(packet().contentHash, packet().contentHash);
  assert.equal(packet().recordHash, packet().recordHash);
});

test("editing the report fails the signature", () => {
  const built = packet();
  const tampered = { ...built, report: "There is nothing notable in this build." };
  const result = verifyAnalysisPacket(tampered, KEY);
  assert.equal(result.ok, false);
  assert.match(result.ok === false ? result.reason : "", /content hash/);
});

test("recomputing both digests still fails: the key is not in the file", () => {
  const built = packet();
  // A forger who understood the format but not the key: rewrite the report, then
  // rebuild every digest they can see.
  const { generatedAt, contentHash, recordHash, signature, algorithm, ...content } = {
    ...built,
    report: "Rewritten.",
  };
  void generatedAt; void contentHash; void recordHash; void signature; void algorithm;
  const stable = (value: unknown): string => {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((k) => `${JSON.stringify(k)}:${stable(record[k])}`).join(",")}}`;
  };
  const digest = (text: string) => createHash("sha256").update(text).digest("hex");
  const { audit, ...record } = content;
  void audit;
  const forged = {
    ...content,
    generatedAt: built.generatedAt,
    contentHash: digest(stable(content)),
    recordHash: digest(stable(record)),
    algorithm: ALGORITHM,
    signature: built.signature,
  };
  const result = verifyAnalysisPacket(forged, KEY);
  assert.equal(result.ok, false);
  assert.match(result.ok === false ? result.reason : "", /signature/);
});

test("editing a transcript alone leaves the record intact and still fails", () => {
  const built = packet();
  // The record digest is over the claim without the transcript, so a reviewer can
  // say exactly this: the claim is unchanged, the packet is not.
  const edited = { ...built, audit: { transcript: "read_file build/other.js" } };
  const result = verifyAnalysisPacket(edited, KEY);
  assert.equal(result.ok, false);
  assert.match(result.ok === false ? result.reason : "", /content hash/);

  const { generatedAt, contentHash, recordHash, signature, algorithm, ...content } = edited;
  void generatedAt; void contentHash; void recordHash; void signature; void algorithm;
  const { audit, ...record } = content;
  void audit;
  assert.equal(sha256Of(stableOf(record)), built.recordHash, "the claim itself is unchanged");
  assert.notEqual(sha256Of(stableOf(content)), built.contentHash, "the packet is not");
});

test("another deployment's key does not verify it", () => {
  const result = verifyAnalysisPacket(packet(), "some-other-deployment-key");
  assert.equal(result.ok, false);
  assert.match(result.ok === false ? result.reason : "", /signature/);
});

test("a document of another kind is refused by name", () => {
  const result = verifyAnalysisPacket({ packet: "sentinel-compliance-posture", version: "1.0" }, KEY);
  assert.equal(result.ok, false);
  assert.match(result.ok === false ? result.reason : "", /Engineer analysis/);
});

test("an artifact path cannot leave the project", () => {
  assert.equal(artifactPath("./build/main.js"), "build/main.js");
  assert.equal(artifactPath("build\\main.js"), "build/main.js");
  assert.throws(() => artifactPath("/etc/passwd"), /absolute/);
  assert.throws(() => artifactPath("C:/Windows/system32"), /absolute/);
  assert.throws(() => artifactPath("../../secrets.env"), /outside the project/);
  assert.throws(() => artifactPath("   "), /needs a path/);
  assert.throws(() => artifactPath("build/\u0000evil.js"), /control characters/);
});

test("one path cannot be claimed twice, and an empty claim is refused", () => {
  assert.throws(
    () => packet({ artifacts: [{ path: "a.js", content: "1" }, { path: "./a.js", content: "2" }] }),
    /named twice/,
  );
  assert.throws(() => packet({ report: "   " }), /needs a report/);
  assert.throws(() => packet({ project: "" }), /needs a project/);
});

test("hashing names the bytes without embedding them", () => {
  const hash = hashArtifact({ path: "build/main.js", content: "console.log('main')" });
  assert.equal(hash.bytes, 19);
  assert.match(hash.sha256, /^[0-9a-f]{64}$/);
  assert.equal(Object.keys(hash).sort().join(","), "bytes,path,sha256");
});
