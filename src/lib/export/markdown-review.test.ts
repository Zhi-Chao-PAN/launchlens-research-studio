// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateMockCompetitorAnalyst, generateMockMarketSizer, generateMockPainDetective } from "@/lib/providers/mock-provider";
import {
  applyClaimAdjudicationPass, applyClaimReviewPass, initializeDeepValidation, registerTrustedReviewSources,
} from "@/lib/research/deep-validation";
import { buildResearchValidation } from "@/lib/research/validation-ledger";
import { createEmptyAgentsRecord, type ResearchSession } from "@/lib/schema/research-schema";
import { formatItemReview } from "./markdown-review";
import { buildResearchExport } from "./json-formatter";
import { markdownFromResearchExport } from "./markdown-formatter";

const now = "2026-01-01T00:00:00Z";
const field = "/marketSize/tam";
const reviewer = { reviewerId: "fixture-reviewer", providerId: "offline", promptVersion: "test" };

function fixture() {
  const market = generateMockMarketSizer("Local catalog study", []);
  market.marketSize.tam = 150;
  const competitor = generateMockCompetitorAnalyst("Local catalog study", []);
  const pain = generateMockPainDetective("Local catalog study", []);
  const catalog = {
    ...market.citations[0], id: "catalog", title: "Synthetic catalog", url: "https://example.org/catalog",
    snippet: "The simulated catalog totals $150 in annual revenue across its 30 shops.",
  };
  market.citations = [catalog];
  market.marketSize.sources = [];
  const session: ResearchSession = {
    id: "offline", query: "Local catalog study", keywords: [], mode: "deep", status: "completed",
    createdAt: now, updatedAt: now, agents: createEmptyAgentsRecord(), citations: [],
  };
  for (const output of [market, competitor, pain]) {
    Object.assign(session.agents[output.agent], { status: "done", output });
  }
  const extracted = initializeDeepValidation(session, { now });
  const claim = extracted.claims.find((item) => item.fieldPath === field)!;
  const independent = {
    ...catalog, id: "audit", title: "Independent audit", url: "https://example.org/audit",
    snippet: "The independent count totals $120 in annual revenue for the same area.", origin: "independent_retrieval" as const, claimIds: [claim.id],
  };
  const pending = registerTrustedReviewSources(extracted, [independent]);
  const match = { claimId: claim.id, claimValueHash: claim.valueHash, confidence: "medium", reviewer };
  const pass = "claim_source_entailment";
  const partial = applyClaimReviewPass(pending, pass, [{
    ...match, pass, verdict: "entailed", supportingSourceIds: claim.sourceIds, contradictingSourceIds: [],
    rationale: "The catalog matches the estimate.",
  }], now);
  const secondPass = "independent_corroboration_conflict";
  const reviewed = applyClaimReviewPass(partial, secondPass, [{
    ...match, pass: secondPass, verdict: "contradicted", supportingSourceIds: [], contradictingSourceIds: ["audit"],
    rationale: "The audit reports a different number.",
  }], now);
  const final = applyClaimAdjudicationPass(reviewed, [{
    ...match, disposition: "conflicted", limitations: ["Two different sample periods."],
  }], now);
  return { market, competitor, pain, session, claim, pending, partial, final };
}

describe("per-item Deep Markdown review", () => {
  it("keeps a conflicting TAM review out of the SAM section of the full export", () => {
    const { session, final } = fixture();
    const md = markdownFromResearchExport(buildResearchExport({ ...session, validation: final }));
    const [tam, sam] = md.split("**SAM review**");
    expect(tam).toContain("Deep adjudication:** conflicted");
    expect(tam).toContain("$150 in annual revenue");
    expect(tam).toContain("$120 in annual revenue");
    expect(sam.split("**SOM review**")[0]).toContain("No Deep review recorded");
  });

  it("separates missing metadata, structural checks, and a claim awaiting its first finding", () => {
    const { market, session, pending } = fixture();
    expect(formatItemReview(market, field)).toBe("Claim review unavailable.");
    expect(formatItemReview(market, field, buildResearchValidation(session, now))).toContain("Structural checks only");
    expect(formatItemReview(market, field, pending)).toContain("No Deep review recorded");
  });

  it("presents findings as provisional and uses the adjudication when available", () => {
    const { market, claim, partial, final } = fixture();
    const before = formatItemReview(market, field, partial);
    expect(before).toContain("No adjudication recorded");
    expect(before).toContain("Claim-to-source review: entailed");
    expect(before).toContain("The catalog matches the estimate.");
    expect(before).not.toContain("Independent audit");

    const after = formatItemReview(market, field, final);
    expect(after).toContain(claim.text);
    expect(after).toContain("Deep adjudication:** conflicted");
    expect(after).not.toContain("Claim-to-source review: entailed");
    const [supporting, contradicting] = after.split("**Contradicting sources:**");
    for (const text of ["Supporting sources", claim.sourceIds[0], "Synthetic catalog", "https://example.org/catalog", "simulated catalog"]) {
      expect(supporting).toContain(text);
    }
    for (const text of ["audit", "Independent audit", "https://example.org/audit", "independent count totals $120", "Two different sample periods"]) {
      expect(contradicting).toContain(text);
    }
    expect(supporting).not.toContain("Independent audit");
    expect(contradicting).not.toContain("Synthetic catalog");
  });

  it("matches the current field, bounded text, and result hash independently", () => {
    const { market, claim, partial, final } = fixture();
    expect(formatItemReview(market, "/marketSize/sam", final)).not.toContain("conflicted");
    expect(formatItemReview(market, field, {
      ...final, adjudications: final.adjudications.map((item) => ({ ...item, claimValueHash: "older" })),
    })).toContain("No adjudication recorded");
    expect(formatItemReview(market, field, {
      ...partial, findings: partial.findings.map((item) => ({ ...item, claimValueHash: "older" })),
    })).toContain("No Deep review recorded");
    expect(formatItemReview(market, field, {
      ...final, claims: [{ ...claim, text: "Different statement" }],
    })).toContain("No Deep review recorded");
    market.marketSize.tam += 1;
    expect(formatItemReview(market, field, final)).toBe("No Deep review recorded for this value.");
  });

  it("limits compound entries to the fields in the extracted claim", () => {
    const { competitor, pain, pending } = fixture();
    for (const [output, path] of [[competitor, "/competitors/0"], [pain, "/painPoints/0"]] as const) {
      const claim = pending.claims.find((item) => item.fieldPath === path)!;
      expect(formatItemReview(output, path, pending)).toContain(claim.text);
    }
    const row = competitor.competitors[0];
    row.strengths = ["Unreviewed extra strength"];
    expect(formatItemReview(competitor, "/competitors/0", pending)).not.toContain(row.strengths[0]);
    row.pricing.max += 1;
    expect(formatItemReview(competitor, "/competitors/0", pending)).toBe("No Deep review recorded for this value.");
    pain.painPoints[0].pain = "Different pain";
    expect(formatItemReview(pain, "/painPoints/0", pending)).toBe("No Deep review recorded for this value.");
  });

  it("cannot borrow an independent review source from a sibling claim", () => {
    const { market, final } = fixture();
    const wrongBinding = {
      ...final, reviewSources: final.reviewSources.map((source) =>
        source.id === "audit" ? { ...source, claimIds: ["sibling"] } : source,
      ),
    };
    const report = formatItemReview(market, field, wrongBinding);
    expect(report).toContain("Review evidence is incomplete");
    expect(report).not.toContain("Independent audit");
    expect(report).not.toContain("conflicted");
  });

  it("omits unsupported positive and mixed verdicts from inconsistent stored records", () => {
    const { market, claim, partial, final } = fixture();
    const finding = partial.findings[0];
    const oldRecords = [
      { ...partial, findings: [{ ...finding, supportingSourceIds: [] }] },
      { ...final, adjudications: [{ ...final.adjudications[0], disposition: "supported" as const, supportingSourceIds: [] }] },
      { ...final, findings: final.findings.map((item) => item.pass === "independent_corroboration_conflict"
          ? { ...item, verdict: "mixed" as const, supportingSourceIds: [] } : item) },
      { ...final, reviewSources: final.reviewSources.map((source) =>
          source.id === claim.sourceIds[0] ? { ...source, snippet: "  " } : source) },
      { ...final, reviewSources: [...final.reviewSources, { ...final.reviewSources[0], snippet: "Other excerpt." }] },
    ];
    for (const ledger of oldRecords) {
      const report = formatItemReview(market, field, ledger);
      expect(report).toContain("Review evidence is incomplete");
      expect(report).not.toMatch(/Deep adjudication|: entailed|: mixed/);
    }
  });

  it("explains a negative finding and preserves an adjudicated independent contradiction", () => {
    const { market, claim, pending } = fixture();
    const match = { claimId: claim.id, claimValueHash: claim.valueHash, reviewer, confidence: "low" };
    const firstPass = "claim_source_entailment";
    const partial = applyClaimReviewPass(pending, firstPass, [{
      ...match, pass: firstPass, verdict: "not_entailed", rationale: "The catalog covers another region.",
      supportingSourceIds: [], contradictingSourceIds: [],
    }], now);
    expect(formatItemReview(market, field, partial)).toContain("The catalog covers another region.");
    const secondPass = "independent_corroboration_conflict";
    const reviewed = applyClaimReviewPass(partial, secondPass, [{
      ...match, pass: secondPass, verdict: "contradicted", rationale: "The audit disagrees.",
      supportingSourceIds: [], contradictingSourceIds: ["audit"],
    }], now);
    const final = applyClaimAdjudicationPass(reviewed, [{ ...match, disposition: "conflicted" }], now);
    const report = formatItemReview(market, field, final);
    expect(report).toContain("Deep adjudication:** conflicted");
    expect(report).toContain("Contradicting sources:");
    expect(report).not.toContain("Supporting sources:");
  });
});
