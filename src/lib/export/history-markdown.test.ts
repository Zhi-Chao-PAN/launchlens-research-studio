// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateMockCompetitorAnalyst, generateMockMarketSizer, generateMockPainDetective } from "@/lib/providers/mock-provider";
import { applyClaimReviewPass, initializeDeepValidation } from "@/lib/research/deep-validation";
import { researchRunFromSession } from "@/lib/research/run-store";
import { buildResearchValidation } from "@/lib/research/validation-ledger";
import { createEmptyAgentsRecord, type ResearchSession } from "@/lib/schema/research-schema";
import { historicalReportMarkdown } from "./history-markdown";

const query = "Sample tool catalog";
const now = "2026-01-01T00:00:00Z";

function fixture() {
  const market = generateMockMarketSizer(query, []);
  market.marketSize.tam = 150;
  market.marketSize.sources = ["catalog"];
  market.citations = [{
    id: "catalog", title: "Sample annual catalog", url: "https://example.org/catalog#totals",
    snippet: "All shops together report $150 per year.", accessedAt: now, confidence: "high", agent: market.agent,
  }];
  const competitor = generateMockCompetitorAnalyst(query, []);
  const pain = generateMockPainDetective(query, []);
  const session: ResearchSession = {
    id: "sample-catalog", query, keywords: [], mode: "standard", providerId: "offline",
    createdAt: now, updatedAt: now, status: "completed", agents: createEmptyAgentsRecord(), citations: [],
  };
  for (const output of [market, competitor, pain]) {
    Object.assign(session.agents[output.agent], { status: "done", progress: 100, output });
  }
  return { session, market, competitor, pain };
}

function section(markdown: string, start: string, next?: string): string {
  const begin = markdown.indexOf(start);
  expect(begin, start).toBeGreaterThanOrEqual(0);
  const end = next ? markdown.indexOf(next, begin + start.length) : markdown.length;
  expect(end, next).toBeGreaterThan(begin);
  return markdown.slice(begin, end);
}

describe("Markdown from a saved research dossier", () => {
  it("links cited items to their specialist's source and excerpt without lending sources to uncited items", () => {
    const { session, market, competitor, pain } = fixture();
    session.validation = buildResearchValidation(session, now);
    const markdown = historicalReportMarkdown(researchRunFromSession(session));
    for (const [output, start, next] of [
      [market, "\n## Market Sizer", "\n## Competitor Analyst"],
      [competitor, "\n## Competitor Analyst", "\n## Pain Detective"],
      [pain, "\n## Pain Detective"],
    ] as const) {
      const body = section(markdown, start, next);
      const source = output.citations[0];
      const itemSources = body.split("\n### Citations")[0].match(/Reported sources:[^\n]+/)?.[0];
      expect(itemSources).toContain(source.id);
      expect(itemSources).toContain(source.title);
      expect(body).toContain(source.url);
      expect(body).toContain(source.snippet);
      expect(body).toContain("Structural checks only");
    }
    for (const body of [
      section(markdown, "#### " + competitor.competitors[2].name, "### Market Gaps"),
      section(markdown, pain.painPoints[2].pain, "### Unmet Needs"),
    ]) {
      expect(body).toContain("No source cited for this item");
      expect(body).not.toMatch(/cite-comp-|cite-pain-/);
    }
    expect(markdown).toMatch(/estimates and interpretations/i);
    expect(markdown).toMatch(/factual accuracy (was|were) not assessed/i);
  });

  it("labels mock and fallback outputs even in a dossier saved without a validation ledger", () => {
    const { session, market, competitor } = fixture();
    session.agents[market.agent].resolvedProviderId = "mock";
    session.agents[competitor.agent].degraded = true;
    session.agents[competitor.agent].degradedReason = "breaker_open";
    const markdown = historicalReportMarkdown(researchRunFromSession(session));
    expect(markdown).toMatch(/no recorded verification status/i);
    for (const [start, next] of [["Market Sizer", "Competitor Analyst"], ["Competitor Analyst", "Pain Detective"]]) {
      const body = section(markdown, "\n## " + start, "\n## " + next);
      expect(body).toMatch(/illustrative/i);
      expect(body).toMatch(/Claim review unavailable/i);
    }
    expect(section(markdown, "\n## Pain Detective")).not.toMatch(/illustrative/i);
  });

  it("keeps a persisted partial Deep finding and its source scoped to the reviewed market value", () => {
    const { session, market } = fixture();
    session.mode = "deep";
    const ledger = initializeDeepValidation(session, { now });
    const claim = ledger.claims.find((candidate) => candidate.fieldPath === "/marketSize/tam")!;
    const pass = "claim_source_entailment";
    session.validation = applyClaimReviewPass(ledger, pass, [{
      pass, claimId: claim.id, claimValueHash: claim.valueHash, verdict: "entailed", confidence: "high",
      supportingSourceIds: claim.sourceIds, contradictingSourceIds: [], rationale: "The catalog totals match TAM.",
      reviewer: { reviewerId: "catalog-check", providerId: "offline", promptVersion: "test" },
    }], now);
    const markdown = historicalReportMarkdown(researchRunFromSession(session));
    const tam = section(markdown, "**TAM review**", "**SAM review**");
    expect(tam).toContain("Claim-to-source review: entailed");
    expect(tam).toContain("No adjudication recorded");
    expect(tam).toContain("The catalog totals match TAM.");
    expect(tam).toContain(market.citations[0].snippet);
    const sam = section(markdown, "**SAM review**", "**SOM review**");
    expect(sam).toContain("No Deep review recorded");
    expect(sam).not.toMatch(/entailed|catalog totals match TAM/);
  });

  it.each(["failed", "cancelled"] as const)("preserves %s status, partial specialist output and a separately saved result", status => {
    const { session, market } = fixture();
    const run = researchRunFromSession(session, status);
    run.result = "Only the first inventory count was completed.";
    const markdown = historicalReportMarkdown(run);
    expect(markdown).toContain(status);
    expect(markdown).toContain(market.citations[0].snippet);
    expect(markdown).toContain(run.result);
  });
});
