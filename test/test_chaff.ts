import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { chaffPackage, IGNORE_MEASURED_OFFS_ENV, prepareWorkDir, runChaff } from "../scripts/lib/chaff.ts";
import { sha256Of, type Meta } from "../scripts/lib/meta.ts";

/** A sentence with many commas, which max-ten flags; the pinned chaffjs measured max-ten off for literature. */
const MANY_COMMAS = "朝、私は、駅で、友人と、偶然に、会って、少し、話をして、それから、別れた。\n";

const literatureMeta: Meta = {
  id: "self-written-commas",
  title: "self-written",
  language: "ja",
  genre: "literature/fiction",
  format: "text",
  origin: "human",
  license: { name: "MIT" },
  redistribute: true,
  sha256: sha256Of(MANY_COMMAS),
};

describe("runChaff", () => {
  it("gives the findings of a rule measured off for the document's genre, so a verdict on one is never settled as gone", async () => {
    const saved = process.env[IGNORE_MEASURED_OFFS_ENV];
    delete process.env[IGNORE_MEASURED_OFFS_ENV];
    const workDir = mkdtempSync(join(tmpdir(), "chaff-corpus-test-"));
    try {
      prepareWorkDir(workDir, ["ja"]);
      const findings = await runChaff(chaffPackage(undefined), workDir, literatureMeta, MANY_COMMAS);
      assert.ok(
        findings.some((finding) => finding.rule === "max-ten" && finding.line === 1),
        `no max-ten finding among ${JSON.stringify(findings.map((finding) => finding.rule))}`,
      );
    } finally {
      rmSync(workDir, { recursive: true, force: true });
      if (saved !== undefined) process.env[IGNORE_MEASURED_OFFS_ENV] = saved;
    }
  });
});
