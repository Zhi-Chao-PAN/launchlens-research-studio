// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ToastProvider } from "@/components/toast/ToastContext";
import type { buildHistoricalJsonExport } from "@/lib/export/history-json";
import { generateMockAgentOutput, generateMockMarketSizer, generateMockSynthesis } from "@/lib/providers/mock-provider";
import { researchRunFromSession } from "@/lib/research/run-store";
import { buildResearchValidation } from "@/lib/research/validation-ledger";
import { applyClaimReviewPass, initializeDeepValidation } from "@/lib/research/deep-validation";
import { createAgentEvidenceEntry } from "@/lib/research/evidence-ledger";
import type { ResearchRun } from "@/lib/research/storage";
import { agentIdsByOrder, createEmptyAgentsRecord, type ResearchSession } from "@/lib/schema/research-schema";
import { expectPassageLinks, passageFixture } from "@/test/citation-passages.fixture";
import ResearchDetailPage from "./page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/command-palette/CommandPaletteContext", () => ({
  useCommandPalette: () => ({ registerCommands: () => () => {} }),
}));
vi.mock("@/components/related/RelatedRuns", () => ({ RelatedRuns: () => null }));

const query = "Tool lending in the sample district";
const keywords = ["tools"];
const shelfCount = {
  title: "Sample shelf count", url: "https://example.com/shelf-count", snippet: "The pilot shelves held 18 tools.",
};
const legacySource = {
  title: "Archived inventory", url: "https://example.com/inventory", snippet: "The inventory lists six spare tools.",
};

function historicalRun(kind: "legacy" | "partial" | "full"): ResearchRun {
  const now = "2026-02-03T10:00:00Z";
  const market = generateMockMarketSizer(query, keywords);
  market.marketSize.sources = ["count"];
  market.citations = [{ ...shelfCount, id: "count", accessedAt: now, agent: market.agent, confidence: "high" }];
  const synthesis = generateMockSynthesis(query, keywords);
  synthesis.execSummary = kind === "legacy" ? "Legacy pilot summary." : "Pilot demand is uncertain.";
  synthesis.citations = [];

  const session: ResearchSession = {
    id: "a".repeat(32), query, keywords, mode: "standard", providerId: "mock", providerModel: "offline-test",
    createdAt: now, updatedAt: now, status: "completed", agents: createEmptyAgentsRecord(), citations: market.citations,
  };
  for (const output of [market, synthesis]) {
    session.agents[output.agent] = { id: output.agent, status: "done", progress: 100, currentStep: "Done", output };
  }
  if (kind === "full") {
    session.mode = "deep";
    for (const id of agentIdsByOrder()) {
      if (session.agents[id].output) continue;
      session.agents[id] = {
        id, status: "done", progress: 100, currentStep: "Done", output: generateMockAgentOutput(id, query, keywords),
      };
    }
    const evidence = createAgentEvidenceEntry(market.agent, now);
    evidence.retrieval = {
      status: "retrieved", sourceOrigin: "agent_retrieval", providerId: "offline-catalog",
      sources: market.citations, sourceCount: 1,
    };
    evidence.allowlist = { policy: "strict", total: 1, matched: 1, rejected: 0, missingUrl: 0, retained: 1 };
    evidence.grounding = "grounded";
    session.evidence = { version: 1, agents: { [market.agent]: evidence } };
    const ledger = initializeDeepValidation(session, { now });
    const claim = ledger.claims.find(item => item.fieldPath === "/marketSize/tam")!;
    const pass = "claim_source_entailment";
    session.validation = applyClaimReviewPass(ledger, pass, [{
      claimId: claim.id, claimValueHash: claim.valueHash, pass, verdict: "insufficient_evidence",
      reviewer: { reviewerId: "fixture", providerId: "offline", promptVersion: "test" }, confidence: "low",
      supportingSourceIds: [], contradictingSourceIds: [], rationale: "A tool count cannot establish annual revenue.",
    }], now);
  } else {
    session.validation = buildResearchValidation(session, now);
  }
  const run = researchRunFromSession(session);
  run.sources = [...(run.sources ?? []), legacySource];
  if (kind === "legacy") {
    delete run.dossier;
    run.result = JSON.stringify({ execSummary: synthesis.execSummary });
    run.sources = [legacySource];
  }
  return run;
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "execCommand");
});

async function loadPage(run: ResearchRun) {
  const fetch = vi.fn(async (url: string) => {
    if (url !== `/api/research/runs/${run.id}`) throw new Error(`Unexpected request: ${url}`);
    return Response.json(run);
  });
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} });
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { language: "en", clipboard: { writeText } });
  vi.stubGlobal("isSecureContext", true);
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:history-report");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = revokeObjectURL;
  });
  const clickLink = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  const detail = (id: string) => <ToastProvider><ResearchDetailPage params={Promise.resolve({ id })} /></ToastProvider>;
  let view: ReturnType<typeof render>;
  await act(async () => { view = render(detail(run.id)); });
  expect(screen.getByRole("heading", { name: run.query })).toBeTruthy();
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  return { fetch, navigate: (id: string) => act(async () => view.rerender(detail(id))), writeText, createObjectURL, revokeObjectURL, clickLink };
}

async function copyMarkdown() {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Copy Markdown" })); });
}

async function download(format: "Markdown" | "JSON") {
  const name = format === "JSON" ? /JSON.*Structured data/ : /Markdown.*\.md file/;
  if (!screen.queryByRole("button", { name })) {
    fireEvent.click(screen.getByRole("button", { name: /^Export/ }));
  }
  await act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
}

async function exportedMarkdown(run: ResearchRun) {
  const { writeText, createObjectURL } = await loadPage(run);
  await download("Markdown");
  act(() => vi.advanceTimersByTime(1000));
  await copyMarkdown();
  expect(createObjectURL).toHaveBeenCalledOnce();
  expect(writeText).toHaveBeenCalledOnce();
  const copied = writeText.mock.calls[0][0];
  expect(await createObjectURL.mock.calls[0][0].text()).toBe(copied);
  return copied;
}

it("copies and downloads specialist sources and review limits from the saved dossier", async () => {
  const report = await exportedMarkdown(historicalRun("partial"));
  expect(report).toContain("Pilot demand is uncertain.");
  expect(report).toMatch(/Reported sources:[^\n]*Sample shelf count/);
  expect(report).toContain(shelfCount.url);
  expect(report).toContain(shelfCount.snippet);
  expect(report).toMatch(/claim support was not assessed/i);
  const savedReferences = report.split("## Saved references")[1];
  expect(savedReferences).toContain(legacySource.snippet);
  expect(savedReferences).not.toContain(shelfCount.snippet);
  expect(report).not.toMatch(/Reported sources:[^\n]*Archived inventory/);
});

it("keeps the legacy summary and its independent run-level source list", async () => {
  const report = await exportedMarkdown(historicalRun("legacy"));
  expect(report).toContain("Legacy pilot summary.");
  expect(report).toContain(legacySource.title);
  expect(report).toContain(legacySource.url);
  expect(report).toContain(legacySource.snippet);
  expect(report).toMatch(/no saved agent dossier/i);
  expect(report).toMatch(/item-level source links and verification results were not saved/i);
  expect(report).toMatch(/claim-level support was not recorded with these references/i);
  expect(report).not.toMatch(/^## Market Sizer|Reported sources:.*Archived inventory|undefined\/100/m);
});

it("reports a failed clipboard fallback and cleans up before a later copy", async () => {
  const { writeText } = await loadPage(historicalRun("legacy"));
  writeText.mockRejectedValueOnce(new Error("Clipboard unavailable"));
  Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
  await copyMarkdown();
  expect(screen.queryByText(/report copied to clipboard/i)).toBeNull();
  expect(screen.getByText(/failed to copy/i)).toBeTruthy();
  expect(document.querySelector("body > textarea")).toBeNull();
  await copyMarkdown();
  expect(screen.getByText(/report copied to clipboard/i)).toBeTruthy();
});

it("cleans up a failed download and allows a retry", async () => {
  const { createObjectURL, revokeObjectURL, clickLink } = await loadPage(historicalRun("legacy"));
  clickLink.mockImplementationOnce(() => { throw new Error("Download unavailable"); });
  await download("Markdown");
  expect(screen.queryByText(/exported MD/i)).toBeNull();
  expect(screen.getByText(/could not download|export MD.*failed/i)).toBeTruthy();
  expect(document.querySelector("a[download]")).toBeNull();
  expect(screen.queryByRole("button", { name: /Markdown.*\.md file/ })).toBeNull();
  act(() => vi.advanceTimersByTime(1000));
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:history-report");
  await download("Markdown");
  expect(createObjectURL).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/exported MD/i)).toBeTruthy();
});

async function exportedJSON(run: ResearchRun) {
  const { createObjectURL, clickLink } = await loadPage(run);
  await download("JSON");
  expect(clickLink).toHaveBeenCalledOnce();
  const blob = createObjectURL.mock.calls[0][0];
  expect(blob.type).toBe("application/json");
  return JSON.parse(await blob.text()) as ReturnType<typeof buildHistoricalJsonExport>;
}

it("downloads the full saved dossier alongside the existing synthesis JSON projection", async () => {
  const run = historicalRun("full");
  const report = await exportedJSON(run);
  expect(report.dossier).toEqual(run.dossier);
  expect(report).toMatchObject({
    query: run.query, keywords: run.keywords, createdAt: run.createdAt, durationMs: run.durationMs,
    provider: run.provider, model: run.model, status: run.status, mode: run.mode, result: run.result, sources: run.sources,
    synthesis: { execSummary: "Pilot demand is uncertain.", citations: [] },
    historyExport: { version: 1, scope: "full_dossier", savedAgentIds: agentIdsByOrder(), validationRecord: "deep_ledger" },
  });
  expect(report).not.toHaveProperty("id");
  const market = report.dossier?.agents["market-sizer"].output;
  const review = report.dossier?.validation;
  if (market?.agent !== "market-sizer" || review?.version !== 2) throw new Error("Missing saved market evidence");
  const [sourceId] = market.marketSize.sources;
  expect(market.citations.find(source => source.id === sourceId)).toMatchObject(shelfCount);
  expect(report.dossier?.evidence?.agents["market-sizer"]?.retrieval.sources).toContainEqual(
    expect.objectContaining({ id: sourceId, ...shelfCount }),
  );
  const claim = review.claims.find(item => item.fieldPath === "/marketSize/tam")!;
  expect(review.reviewSources.find(source => claim.sourceIds.includes(source.id))).toMatchObject(shelfCount);
  expect(review.findings).toContainEqual(expect.objectContaining({
    claimId: claim.id, claimValueHash: claim.valueHash, verdict: "insufficient_evidence",
  }));
  expect(review.semanticValidation.factualAccuracy).toBe("not_established");
});

it("marks a saved two-agent dossier as partial", async () => {
  const run = historicalRun("partial");
  const report = await exportedJSON(run);
  expect(report.historyExport).toMatchObject({
    scope: "partial_dossier", savedAgentIds: ["market-sizer", "synthesis"], validationRecord: "structural_ledger",
  });
  expect(report.dossier?.validation).toMatchObject({ version: 1, semanticValidation: { status: "not_run" } });
});

it("reconstructs the item passages from the saved dossier even when the run kept one source per URL", async () => {
  const { session, commonId, aliasId, inventory, feedback } = passageFixture();
  const run = researchRunFromSession(session);
  const report = await exportedJSON(run);
  expect(run.sources).toHaveLength(1);
  expect(run.sources?.[0].snippet).toBe(inventory);
  // The original bibliography row keeps its position and shape. The dossier adds its other excerpt once.
  expect(report.sources).toEqual([run.sources![0], { ...run.sources![0], snippet: feedback }]);
  expectPassageLinks(report.citationIndex, commonId, aliasId);
});

it("keeps the original legacy summary, run-level sources and flattened synthesis", async () => {
  const run = historicalRun("legacy");
  const report = await exportedJSON(run);
  expect(report).toMatchObject({
    result: run.result, sources: [legacySource], synthesis: { execSummary: "Legacy pilot summary." },
    historyExport: { version: 1, scope: "summary_only", savedAgentIds: [], validationRecord: "not_recorded" },
  });
  for (const key of ["id", "dossier", "evidence", "validation", "citationIndex"]) expect(report).not.toHaveProperty(key);
});

it.each([
  ["summary_only", "Six volunteers signed up.\nRetention has yet to be measured."],
  ["record_only", ""],
])("preserves the original raw record fields for %s JSON", async (scope, result) => {
  const run = { ...historicalRun("legacy"), result };
  const report = await exportedJSON(run);
  expect(report).toMatchObject(run);
  expect(report.historyExport).toMatchObject({ scope, savedAgentIds: [], validationRecord: "not_recorded" });
  for (const key of ["synthesis", "dossier", "evidence", "validation", "citationIndex"]) expect(report).not.toHaveProperty(key);
});

it.each([401, 403, 404])("removes the previous JSON download while a new request returns HTTP %i", async status => {
  const run = historicalRun("full");
  const { fetch, navigate, createObjectURL } = await loadPage(run);
  fireEvent.click(screen.getByRole("button", { name: /^Export/ }));
  expect(screen.getByRole("button", { name: /JSON.*Structured data/ })).toBeTruthy();

  let respond!: (response: Response) => void;
  fetch.mockReturnValueOnce(new Promise<Response>(resolve => { respond = resolve; }));
  const nextId = "b".repeat(32);
  await navigate(nextId);
  expect(fetch.mock.lastCall?.[0]).toBe(`/api/research/runs/${nextId}`);
  expect(screen.queryByRole("button", { name: /JSON.*Structured data/ })).toBeNull();
  await act(async () => { respond(new Response(null, { status })); });
  expect(screen.getByRole(status === 404 ? "status" : "alert")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: run.query })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Export/ })).toBeNull();
  expect(createObjectURL).not.toHaveBeenCalled();
});

it("keeps a single review entry after other historical controls rerender", async () => {
  await loadPage(historicalRun("full"));
  await download("JSON");
  expect(screen.getAllByRole("button", { name: "Review evidence" })).toHaveLength(1);
});
