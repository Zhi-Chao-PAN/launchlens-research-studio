// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { savePersonalNote } from "@/lib/research/notes";
import { ExportActions } from "./ExportActions";
import { ToastProvider } from "@/components/toast/ToastContext";
import { mockResearchProvider } from "@/lib/providers/mock-provider-adapter";
import { mockRetrievalProvider } from "@/lib/providers/mock-retrieval-provider";
import { createResearchSession, deleteSession, runResearchSession } from "@/lib/research/research-engine";
import { buildResearchValidation } from "@/lib/research/validation-ledger";
import type { ResearchExport } from "@/lib/export/json-formatter";
import type { AgentOutput, Competitor, MarketSizerOutput, ResearchSession, SourceCitation } from "@/lib/schema/research-schema";
import { expectPassageLinks, passageFixture } from "@/test/citation-passages.fixture";

// Keep the normal engine, evidence ledger and UI. Only the I/O boundaries are local.
vi.hoisted(() => vi.stubEnv("LAUNCHLENS_STORAGE_DIR", ""));
vi.mock("@/lib/research/redis-client", () => ({ getRedis: () => null }));
vi.mock("@/lib/providers/provider-registry", () => ({ selectProvider: () => mockResearchProvider }));
vi.mock("@/lib/providers/retrieval-registry", () => ({ selectRetrievalProvider: () => mockRetrievalProvider }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
afterAll(() => vi.unstubAllEnvs());

async function exportViaBothActions(session: ResearchSession, format: "JSON" | "Markdown") {
  // Freeze the export timestamp so the two separately triggered files can be compared.
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:report");
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL() {}
  });
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

  render(<ToastProvider><ExportActions session={session} /></ToastProvider>);
  fireEvent.click(screen.getByRole("button", { name: `Download ${format}` }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: `Copy ${format}` }));
  });

  expect(createObjectURL).toHaveBeenCalledOnce();
  expect(writeText).toHaveBeenCalledOnce();
  return { downloaded: await createObjectURL.mock.calls[0][0].text(), copied: writeText.mock.calls[0][0] };
}

it("exports the sources and verification limits of an offline research session through both JSON actions", async () => {
  const input = createResearchSession("Marketing research for an independent studio", ["marketing"]);
  const session = await runResearchSession(input.id, { speedMultiplier: 1000 });
  deleteSession(input.id);
  expect(session.status).toBe("completed");
  expect(session.citations.length).toBeGreaterThan(0);

  const { downloaded, copied } = await exportViaBothActions(session, "JSON");
  const report: ResearchExport = JSON.parse(downloaded);
  expect(JSON.parse(copied)).toEqual(report);
  // The engine counts source URLs once; different agents may cite a URL under separate IDs.
  expect(new Set(report.citations.map(source => source.url)))
    .toEqual(new Set(session.citations.map(source => source.url)));
  expect(report.meta.totalCitations).toBe(report.citations.length);
  for (const agent of Object.values(session.agents)) {
    for (const citation of agent.output?.citations ?? []) {
      expect(report.citations).toContainEqual(expect.objectContaining({ id: citation.id, url: citation.url }));
    }
  }
  expect(report.meta.completedAgents).toHaveLength(6);
  expect(report.session).toMatchObject({
    query: input.query, createdAt: input.createdAt, updatedAt: session.updatedAt,
  });
  const market = report.outputs["market-sizer"];
  if (market?.agent !== "market-sizer") throw new Error("Missing market estimate");
  const marketSourceId = market.marketSize.sources[0];
  expect(report.citations.find((source) => source.id === marketSourceId)).toMatchObject({
    url: "https://example.com/report/ai-marketing-2026",
    snippet: expect.stringContaining("$85.6B"),
  });
  expect(report.evidence?.agents["market-sizer"]?.grounding).toBe("ungrounded");
  expect(report.validation).toMatchObject({
    provenance: { mockAgents: expect.arrayContaining(["market-sizer", "synthesis"]) },
    semanticValidation: { status: "not_run", factualAccuracy: false },
  });
});

it("keeps the source passage for each item when agents cite the same URL", async () => {
  const { session, commonId, aliasId, inventory, feedback } = passageFixture();
  const { downloaded, copied } = await exportViaBothActions(session, "JSON");
  const report: ResearchExport = JSON.parse(downloaded);
  expect(JSON.parse(copied)).toEqual(report);
  const oldRow = report.citations.filter(source => source.id === commonId);
  expect(oldRow).toHaveLength(1);
  expect(oldRow[0].snippet).toBe("");
  expect(oldRow[0].passageIndexes?.map(i => report.citationIndex?.passages[i].snippet).sort())
    .toEqual([inventory, feedback].sort());
  expect(report.citations.find(source => source.id === aliasId)?.snippet).toBe(inventory);
  expectPassageLinks(report.citationIndex, commonId, aliasId);
});

function citation(agent: SourceCitation["agent"], id: string, slug: string, title: string, snippet: string): SourceCitation {
  return {
    id, agent, title, url: `https://example.com/${slug}`, snippet,
    accessedAt: "2026-01-01T00:00:00Z", confidence: "high",
  };
}

function marketEstimate(citations: SourceCitation[]): MarketSizerOutput {
  return {
    agent: "market-sizer", summary: "Estimated demand for a tool library.", citations,
    marketSize: {
      tam: 150, sam: 30, som: 6, currency: "USD", unit: "revenue", confidence: "high",
      growthRate: 3, growthTrend: "stable", sources: citations.map(source => source.id),
    },
    keyTrends: [], targetSegments: [],
  };
}

function competitor(name: string, sourceId: string): Competitor {
  return {
    id: name, name, tagline: "", strengths: [], weaknesses: [], positioning: "niche",
    pricing: { min: 5, max: 10, currency: "USD", model: "monthly" },
    differentiation: "", citations: [sourceId],
  };
}

function fixtureSession(outputs: AgentOutput[]): ResearchSession {
  const session = createResearchSession("Research a tool library for the sample neighborhood", []);
  deleteSession(session.id);
  for (const output of outputs) {
    session.agents[output.agent] = { id: output.agent, status: "done", progress: 100, currentStep: "Done", output };
  }
  session.status = "completed";
  session.validation = buildResearchValidation(session);
  return session;
}

function itemReferences(markdown: string, start: string, end: string): string {
  const from = markdown.indexOf(start);
  const to = markdown.indexOf(end, from + start.length);
  expect(from).toBeGreaterThanOrEqual(0);
  expect(to).toBeGreaterThan(from);
  return markdown.slice(from, to).match(/Reported sources[^\n]*/i)?.[0] ?? "";
}

it("keeps each estimate, competitor and pain point linked to its own reported sources in Markdown", async () => {
  const survey = citation("market-sizer", "local-1", "survey", "Trial survey", "30 shops each budgeted $5 per year.");
  const atlas = citation("competitor-analyst", "local-1", "atlas", "Trial price sheet", "Atlas lists monthly plans at $5 and $10.");
  const birch = citation("competitor-analyst", "local-2", "birch", "Trial catalogue", "Birch rents hand tools to neighborhood shops.");
  const diary = citation("pain-detective", "local-1", "diary", "Trial diary", "Pickup closed before two of the trial customers arrived.");
  const session = fixtureSession([
    marketEstimate([survey]),
    {
      agent: "competitor-analyst", summary: "", competitiveMatrix: [], gaps: [],
      competitors: [competitor("Atlas lending", atlas.id), competitor("Birch depot", birch.id)],
      citations: [birch, atlas],
    },
    {
      agent: "pain-detective", summary: "", citations: [diary], unmetNeeds: [], userPersonas: [],
      painPoints: [{
        id: "pain", pain: "Pickup window too short", frequency: "occasional", severity: "mild",
        quotes: [], userSegments: [], citations: [diary.id, "missing-diary"],
      }],
    },
  ]);

  const { copied, downloaded } = await exportViaBothActions(session, "Markdown");
  expect(copied).toBe(downloaded);
  const market = itemReferences(copied, "Market Size Estimate", "Key Trends");
  const first = itemReferences(copied, "Atlas lending", "Birch depot");
  const second = itemReferences(copied, "Birch depot", "Market Gaps");
  const pain = itemReferences(copied, "Pickup window too short", "Unmet Needs");
  expect(market).toContain(survey.title);
  expect(first).toContain(atlas.title);
  expect(first).not.toContain(birch.title);
  expect(second).toContain(birch.title);
  expect(second).not.toContain(atlas.title);
  expect(pain).toContain(diary.title);
  expect(pain).toMatch(/Unresolved ID.*missing-diary/i);
  for (const source of [survey, atlas, birch, diary]) {
    const link = `[${source.title}](${source.url})`;
    expect(copied).toContain(link);
    const excerpt = copied.slice(copied.indexOf(link)).match(/^\s*> (.+)$/m)?.[1];
    expect(excerpt).toBe(source.snippet);
  }
  expect(copied).toMatch(/claim support was not assessed/i);
  expect(copied).toMatch(/illustrative|mock/i);
});

it("marks an uncited estimate and the limits of structural review in standalone Markdown", async () => {
  const session = fixtureSession([marketEstimate([])]);
  const { downloaded, copied } = await exportViaBothActions(session, "Markdown");
  expect(downloaded).toBe(copied);
  expect(copied).not.toMatch(/every claim is backed by citations/i);
  expect(copied).toContain("No source cited for this item.");
  expect(copied).toMatch(/claim support was not assessed/i);
});

it("requires a fresh opt-in before including personal notes in each copy", async () => {
  const session = fixtureSession([marketEstimate([])]);
  savePersonalNote(session.id, "Private forecast");
  const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<ToastProvider><ExportActions session={session} /></ToastProvider>);
  const copy = () => fireEvent.click(screen.getByRole("button", { name: /Copy JSON|Copied!/ }));
  await act(async () => { copy(); });
  fireEvent.click(screen.getByRole("checkbox", { name: /Include personal notes/ }));
  await act(async () => { copy(); });
  await act(async () => { copy(); });
  expect(writeText.mock.calls.map(([text]) => JSON.parse(text).notes?.personalNote))
    .toEqual([undefined, "Private forecast", undefined]);
});
