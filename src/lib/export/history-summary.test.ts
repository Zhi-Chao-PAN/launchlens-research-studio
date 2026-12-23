// @vitest-environment node
import { describe, expect, it } from "vitest";
import { formatStoredSummary } from "./history-summary";

describe("formatStoredSummary", () => {
  it("keeps the actual fields of a fenced synthesis, including zero and partial rows", () => {
    const saved = {
      execSummary: "The library pilot may attract volunteers.",
      opportunityScore: 0,
      keyInsights: [{ insight: "Compare the two shifts." }, "Record late returns."],
      topThreeOpportunities: [{ description: "Extend the loan period.", rationale: "Volunteers asked for it." }],
      topThreeRisks: [{ title: "Late returns", mitigation: "Offer a reminder." }],
      recommendedNextStep: "Interview the volunteer coordinator.",
      citations: [{ title: "Shift log", url: "https://example.org/log#late", snippet: "The evening shift ended early." }],
    };
    const result = "```json\n" + JSON.stringify(saved) + "\n```";
    const report = formatStoredSummary(result, [saved.citations[0], { title: "Anonymous note", snippet: "Only one shift was observed." }]);
    for (const value of ["library pilot", "0/100", "Compare the two shifts.", "Record late returns.",
      "Extend the loan period.", "Volunteers asked for it.", "Late returns", "Offer a reminder.",
      "Interview the volunteer coordinator.", "https://example.org/log#late", "The evening shift ended early.", "Only one shift was observed."]) {
      expect(report).toContain(value);
    }
    expect(report.match(/The evening shift ended early\./g)).toHaveLength(1);
    expect(report.indexOf("Shift log")).toBeGreaterThan(report.indexOf("Saved references"));
    expect(report).not.toMatch(/Risk score|confidence|supporting agents|undefined|NaN/i);
  });

  it("accepts a partial object without execSummary and respects its recorded labels", () => {
    const report = formatStoredSummary(JSON.stringify({
      riskScore: 72,
      keyInsights: [{ insight: "Check the queue.", confidence: "low", supportingAgents: ["pain-detective"] }],
      citations: [{ id: "survey-1", title: "Survey", snippet: "One weekday.", confidence: "medium" }],
    }));
    for (const saved of ["72/100", "Check the queue.", "low", "pain-detective", "survey-1", "medium"]) {
      expect(report).toContain(saved);
    }
    expect(report).not.toMatch(/Executive summary|Opportunity score|50\/100/i);
  });

  it("keeps plain text and unrecognized JSON verbatim in a literal block", () => {
    for (const raw of ["First paragraph.\n\n```\nSaved [1].\n```", '{"old_format":{"observation":"Closed on Monday."}}']) {
      const report = formatStoredSummary(raw);
      expect(report).toContain(raw);
      expect(report).toContain("Saved result");
      expect(report).toContain("No references were saved with this summary.");
      expect(report).not.toContain("Reported scores");
    }
  });

  it("can export references by themselves without bringing unsupported links into the report", () => {
    const report = formatStoredSummary(JSON.stringify({
      keyInsights: [], citations: [{ title: "Legacy log", url: "file:///example.txt", snippet: "Twelve sample entries." }],
    }), [{ title: "", url: "https://example.org/ref_(1)#entry" }]);
    expect(report).toContain("No result text was saved.");
    expect(report).toContain("Legacy log");
    expect(report).toContain("Twelve sample entries.");
    expect(report).toContain("https://example.org/ref_%281%29#entry");
    expect(report).not.toContain("file://");
    for (const empty of [undefined, "  ", "[]", '{"keyInsights":[],"citations":[]}']) {
      const blank = formatStoredSummary(empty);
      expect(blank).toContain("No result text was saved.");
      expect(blank).toContain("No references were saved with this summary.");
    }
  });
});
