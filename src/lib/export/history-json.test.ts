import { expect, it } from "vitest";
import { generateMockAgentOutput } from "@/lib/providers/mock-provider";
import { applyClaimReviewPass, initializeDeepValidation } from "@/lib/research/deep-validation";
import { researchRunFromSession } from "@/lib/research/run-store";
import { parseSynthesis } from "@/lib/research/synthesis-parser";
import { buildResearchValidation } from "@/lib/research/validation-ledger";
import type { ResearchRun } from "@/lib/research/storage";
import { agentIdsByOrder, createEmptyAgentsRecord, type ResearchSession, type SourceCitation } from "@/lib/schema/research-schema";
import { buildHistoricalJsonExport } from "./history-json";

const now = "2026-01-01T00:00:00Z";
const ids = agentIdsByOrder();

function completeSession(): ResearchSession {
  const session: ResearchSession = {
    id: "offline-catalog", query: "Sample shop catalog", keywords: ["sample"], mode: "standard",
    createdAt: now, updatedAt: now, providerId: "mock", status: "completed",
    agents: createEmptyAgentsRecord(), citations: [],
  };
  for (const id of ids) {
    const output = generateMockAgentOutput(id, session.query, session.keywords);
    session.agents[id] = { id, status: "done", progress: 100, currentStep: "Done", output };
  }
  return session;
}

it("preserves a saved Deep finding, its reviewed field and value, and its precise source", () => {
  const session = completeSession();
  session.mode = "deep";
  const market = session.agents["market-sizer"].output;
  if (market?.agent !== "market-sizer") throw new Error("Missing fixture market estimate");
  market.marketSize.tam = 400;
  market.marketSize.sources = ["catalog-total"];
  const catalogUrl = "https://example.org/catalog";
  const source = {
    id: "catalog-total", title: "Sample annual catalog", url: `${catalogUrl}#total`,
    snippet: "The four shop subscriptions total $400 per year.", accessedAt: now,
    agent: market.agent, confidence: "high" as const,
  };
  market.citations = [source];
  const ledger = initializeDeepValidation(session, { now });
  const claim = ledger.claims.find(item => item.fieldPath === "/marketSize/tam")!;
  const pass = "claim_source_entailment";
  session.validation = applyClaimReviewPass(ledger, pass, [{
    pass, claimId: claim.id, claimValueHash: claim.valueHash, verdict: "entailed", confidence: "high",
    supportingSourceIds: claim.sourceIds, contradictingSourceIds: [], rationale: "The saved total matches.",
    reviewer: { reviewerId: "catalog-check", providerId: "offline", promptVersion: "1" },
  }], now);
  const run = { ...researchRunFromSession(session), transportMemo: "Internal fixture metadata" };
  const saved = structuredClone(run.dossier);
  const synthesis = parseSynthesis(run.result);
  expect(synthesis).not.toBeNull();
  const report = buildHistoricalJsonExport(run, synthesis);
  expect(report.dossier).toEqual(saved);
  expect(report.dossier?.agents["market-sizer"]?.output?.citations).toEqual([source]);
  expect(report).toMatchObject({
    synthesis,
    historyExport: { scope: "full_dossier", savedAgentIds: ids, validationRecord: "deep_ledger" },
    dossier: { validation: {
      claims: expect.arrayContaining([expect.objectContaining({
        id: claim.id, fieldPath: "/marketSize/tam", valueHash: claim.valueHash, sourceIds: claim.sourceIds,
      })]),
      findings: [expect.objectContaining({
        claimId: claim.id, claimValueHash: claim.valueHash, verdict: "entailed", supportingSourceIds: claim.sourceIds,
      })],
      reviewSources: expect.arrayContaining([expect.objectContaining({
        id: claim.sourceIds[0], url: catalogUrl, snippet: source.snippet,
      })]),
      adjudications: [],
      semanticValidation: { status: "in_progress", factualAccuracy: "not_established", sourceReliability: "not_assessed" },
    } },
  });
  expect(report).not.toHaveProperty("id");
  expect(report).not.toHaveProperty("transportMemo");
});

it("counts saved outputs separately from recorded validation and skips mismatched slots", () => {
  const session = completeSession();
  const run = researchRunFromSession(session);
  expect(buildHistoricalJsonExport(run, null).historyExport).toEqual({
    version: 1, scope: "full_dossier", savedAgentIds: ids, validationRecord: "not_recorded",
  });
  delete session.agents["channel-scout"].output;
  session.agents["pricing-scout"].output = session.agents["pain-detective"].output;
  session.validation = buildResearchValidation(session, now);
  const partial = researchRunFromSession(session, "cancelled");
  const report = buildHistoricalJsonExport(partial, null);
  expect(report.historyExport).toEqual({
    version: 1, scope: "partial_dossier", savedAgentIds: ids.filter(id => id !== "channel-scout" && id !== "pricing-scout"),
    validationRecord: "structural_ledger",
  });
  expect(report.dossier).toEqual(partial.dossier);
});

const legacy: ResearchRun = {
  id: "legacy", query: "Catalog survey", keywords: [], result: "", sources: [],
  provider: "mock", model: "mock", createdAt: Date.parse(now), durationMs: 0, status: "completed",
};

it.each([
  { result: "Survey notes.", sources: [], scope: "summary_only" },
  { result: "", sources: [], scope: "record_only" },
  { result: "", sources: [{ title: "Catalog", url: "https://example.org/catalog" }], scope: "record_only" },
])("retains a legacy $scope record with sources $sources", ({ result, sources, scope }) => {
  const run = { ...legacy, result, sources };
  const report = buildHistoricalJsonExport(run, null);
  expect(report).toMatchObject({ ...run, historyExport: { version: 1, scope, savedAgentIds: [], validationRecord: "not_recorded" } });
  expect(report).not.toHaveProperty("synthesis");
  expect(report).not.toHaveProperty("dossier");
  expect(report).not.toHaveProperty("citationIndex");
});

it("keeps unknown dossier and ledger versions intact without claiming to understand them", () => {
  const future = { version: 77, note: "Saved in a newer release" };
  const unreadable = { ...legacy, dossier: JSON.parse(JSON.stringify(future)) };
  expect(buildHistoricalJsonExport(unreadable, null)).not.toHaveProperty("citationIndex");
  expect(buildHistoricalJsonExport(unreadable, null)).toMatchObject({
    dossier: future, historyExport: { scope: "unrecognized_dossier", savedAgentIds: [], validationRecord: "unrecognized" },
  });
  const run = researchRunFromSession(completeSession());
  run.dossier!.validation = JSON.parse(JSON.stringify(future));
  expect(buildHistoricalJsonExport(run, null)).toMatchObject({
    dossier: { validation: future }, historyExport: { scope: "full_dossier", validationRecord: "unrecognized" },
  });
});

it("appends distinct saved excerpts to listed URLs while keeping the original bibliography and dossier", () => {
  const url = "https://example.org/catalog";
  const other = "https://example.org/stock";
  const first = { title: "Catalog", url, snippet: "  Four counters.  " };
  const second = { title: "Stock", url: other };
  const third = { title: "Catalog reprint", url, snippet: "Two sites." };
  const run = researchRunFromSession(completeSession());
  run.sources = [first, second, third];
  const market = run.dossier!.agents["market-sizer"].output;
  const competitors = run.dossier!.agents["competitor-analyst"].output;
  const misplaced = run.dossier!.agents["channel-scout"].output;
  if (market?.agent !== "market-sizer" || competitors?.agent !== "competitor-analyst" || !misplaced) {
    throw new Error("Missing agents in offline catalog fixture");
  }
  const citation = (id: string, title: string, url: string, snippet: string): SourceCitation => ({
    id, title, url, snippet, confidence: "low", accessedAt: now, agent: market.agent,
  });
  market.marketSize.sources = ["line"];
  market.citations = [
    citation("line", "Inventory scan", url, "One spare."),
    citation("first", "Retitled catalog", url, "Four counters."),
    citation("third", "Alternate printing", url, "Two sites."),
    citation("other", "Stock count", other, "One spare."),
    citation("unlisted", "Different URL", url + "#table", "Three spares."),
    citation("empty-url", "No URL", "", "Missing URL."),
    citation("empty-excerpt", "No quotation", url, "  "),
  ];
  competitors.citations = [
    { ...citation("line", "Other heading", url, "One spare."), agent: competitors.agent },
  ];
  misplaced.citations = [citation("wrong-slot", "Misplaced output", url, "Unrelated excerpt.")];
  delete run.dossier!.agents["channel-scout"].output;
  run.dossier!.agents["pricing-scout"].output = misplaced;
  const archived = structuredClone(run);
  const report = buildHistoricalJsonExport(run, null);

  expect(run).toEqual(archived);
  expect(report.dossier).toEqual(archived.dossier);
  expect(report.sources).toEqual([
    first, second, third,
    { title: "Inventory scan", url, snippet: "One spare." },
    { title: "Stock count", url: other, snippet: "One spare." },
  ]);
  expect(report.citationIndex?.items).toContainEqual(expect.objectContaining({
    agent: market.agent, path: "/marketSize",
    references: [{ citationId: "line", status: "recorded", passageIndexes: [0] }],
  }));
  expect(report.citationIndex?.passages[0]).toMatchObject({
    url, snippet: "One spare.", references: [
      { agent: market.agent, citationId: "line" },
      { agent: competitors.agent, citationId: "line" },
    ],
  });
  expect(report.citationIndex?.passages.some(passage => passage.snippet === "Unrelated excerpt.")).toBe(false);
  expect(buildHistoricalJsonExport({ ...run, sources: [] }, null).sources).toEqual([]);
  expect(buildHistoricalJsonExport({ ...run, sources: undefined }, null).sources).toBeUndefined();
});
