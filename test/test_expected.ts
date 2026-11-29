import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parse } from "yaml";
import { isFullyJudged, parseExpected } from "../scripts/lib/expected.ts";
import { expectedYaml } from "../scripts/lib/expected-write.ts";
import { findingsFromSarif } from "../scripts/lib/finding.ts";

describe("parseExpected", () => {
  it("reads judged and missed entries, and round-trips through the writer", () => {
    const raw = {
      id: "doc",
      chaff: "0.33.0",
      findings: [
        { rule: "a", line: 1, text: "x", message: "m", verdict: "correct" },
        { rule: "b", line: 2, text: "y", verdict: "false-positive", note: "a heading read as a sentence" },
        { rule: "c", line: 3, what: "article 3 is skipped", verdict: "missed" },
      ],
    };
    const parsed = parseExpected(raw, "doc");
    assert.ok("value" in parsed);
    assert.equal(parsed.value.findings.length, 3);
    assert.deepEqual(parseExpected(parse(expectedYaml(parsed.value)), "doc"), parsed);
  });

  it("reads an empty findings list as a clean, fully judged document", () => {
    const parsed = parseExpected({ id: "doc", chaff: "0.33.0", findings: [] }, "doc");
    assert.ok("value" in parsed);
    assert.equal(isFullyJudged(parsed.value), true);
    assert.equal(isFullyJudged(undefined), false);
  });

  it("is not fully judged while one entry is unjudged", () => {
    const parsed = parseExpected({ id: "doc", chaff: "0.33.0", findings: [{ rule: "a", line: 1, text: "x", verdict: "unjudged" }] }, "doc");
    assert.ok("value" in parsed);
    assert.equal(isFullyJudged(parsed.value), false);
  });

  it("names each broken entry", () => {
    const parsed = parseExpected(
      {
        id: "doc",
        chaff: "0.33.0",
        findings: [{ rule: "a", line: 0, text: "x", verdict: "correct" }, { rule: "a", line: 1, text: "x", verdict: "maybe" }, { rule: "a", line: 1, verdict: "missed" }, "x"],
      },
      "doc",
    );
    assert.deepEqual(parsed, {
      problems: [
        "findings[0]: an entry needs a positive integer `line`",
        "findings[1]: verdict must be one of correct, false-positive, unjudged, missed",
        "findings[2]: a missed entry needs `what`",
        "findings[3]: an entry must be a mapping",
      ],
    });
  });

  it("takes a `test:` entry only as a miss", () => {
    const missed = { rule: "test:invented-detail", line: 3, what: "a figure the request did not give", verdict: "missed" };
    assert.ok("value" in parseExpected({ id: "doc", chaff: "0.33.0", findings: [missed] }, "doc"));
    assert.deepEqual(parseExpected({ id: "doc", chaff: "0.33.0", findings: [{ rule: "test:invented-detail", line: 3, text: "x", verdict: "correct" }] }, "doc"), {
      problems: ["findings[0]: a `test:` entry is a miss: chaff's lint run never gives it"],
    });
  });

  it("checks the header", () => {
    assert.deepEqual(parseExpected({ id: "other", findings: {} }, "doc"), {
      problems: ['id must be "doc" (the file name)', "`chaff` (the version judged against) is required", "`findings` must be a list"],
    });
    assert.deepEqual(parseExpected("text", "doc"), { problems: ["the file must be a mapping"] });
  });
});

describe("needs: reading", () => {
  const withEntry = (entry: Record<string, unknown>): unknown => ({ id: "doc", chaff: "0.33.0", findings: [entry] });
  const fp = { rule: "b", line: 2, text: "y", verdict: "false-positive", note: "only reading tells the two readings apart", needs: "reading" };
  const miss = { rule: "c", line: 3, what: "a gap", verdict: "missed", note: "the gap is in the meaning", needs: "reading" };
  const hashed = { rule: "d", line: 4, sha256: "a".repeat(64), verdict: "false-positive", note: "takes reading", needs: "reading" };

  it("keeps the field on a false positive, a miss and a hashed entry, and round-trips it through the writer", () => {
    const parsed = parseExpected({ id: "doc", chaff: "0.33.0", findings: [fp, miss, hashed] }, "doc");
    assert.ok("value" in parsed);
    assert.deepEqual(
      parsed.value.findings.map((entry) => entry.needs),
      ["reading", "reading", "reading"],
    );
    const yaml = expectedYaml(parsed.value);
    assert.match(yaml, /needs: reading/);
    assert.deepEqual(parseExpected(parse(yaml), "doc"), parsed);
  });

  it("leaves the field out when the entry has none", () => {
    const parsed = parseExpected(withEntry({ ...fp, needs: undefined }), "doc");
    assert.ok("value" in parsed);
    assert.equal("needs" in (parsed.value.findings[0] ?? {}), false);
    assert.doesNotMatch(expectedYaml(parsed.value), /needs/);
  });

  it("takes only the value reading", () => {
    ["meaning", "", 1, true, ["reading"], null].forEach((needs) => {
      assert.deepEqual(parseExpected(withEntry({ ...fp, needs }), "doc"), { problems: ["findings[0]: `needs` must be reading"] });
    });
  });

  it("takes it only on a false-positive or missed entry", () => {
    ["correct", "unjudged"].forEach((verdict) => {
      assert.deepEqual(parseExpected(withEntry({ ...fp, verdict }), "doc"), { problems: ["findings[0]: `needs` goes only on a false-positive or missed entry"] });
    });
  });

  it("needs a non-empty note saying why", () => {
    [undefined, "", "  ", 3].forEach((note) => {
      assert.deepEqual(parseExpected(withEntry({ ...miss, note }), "doc"), { problems: ["findings[0]: an entry with `needs` needs a `note` saying why"] });
    });
  });
});

describe("findingsFromSarif", () => {
  const sarif = (results: unknown[]): unknown => ({ runs: [{ results }] });
  const result = (ruleId: string, startLine: number, startColumn: number): unknown => ({
    ruleId,
    message: { text: "msg" },
    locations: [{ physicalLocation: { region: { startLine, startColumn } } }],
  });

  it("reads rule, line, column, message and the text at the position", () => {
    const findings = findingsFromSarif(sarif([result("chaff/cliche", 2, 5)]), "first\nthe quick fox\n");
    assert.deepEqual(findings, [{ rule: "cliche", line: 2, column: 5, text: "quick fox", message: "msg" }]);
  });

  it("cuts the text at the excerpt length, by characters", () => {
    const [finding] = findingsFromSarif(sarif([result("chaff/a", 1, 1)]), "あ".repeat(60));
    assert.equal(finding?.text, "あ".repeat(40));
  });

  it("puts a finding without a place on line 1, and skips what is not a result", () => {
    const findings = findingsFromSarif(sarif([{ ruleId: "chaff/a", message: { text: "m" } }, { message: {} }, null]), "top line");
    assert.deepEqual(findings, [{ rule: "a", line: 1, column: 1, text: "top line", message: "m" }]);
  });

  it("reads no findings from what is not a SARIF log", () => {
    assert.deepEqual(findingsFromSarif(null, "x"), []);
    assert.deepEqual(findingsFromSarif({ runs: [] }, "x"), []);
  });
});
