import { expect } from "vitest";
import type { ResearchExport } from "@/lib/export/json-formatter";
import {
  generateMockCompetitorAnalyst, generateMockMarketSizer, generateMockPainDetective,
} from "@/lib/providers/mock-provider";
import { allowlistAgentOutput, canonicalizeRetrievedSources } from "@/lib/research/evidence-ledger";
import { createEmptyAgentsRecord, type ResearchSession } from "@/lib/schema/research-schema";

const url = "https://example.com/tool-library/pilot";
const inventory = "The tool library served 24 neighborhood shops.";
const feedback = "Three borrowers reported a delayed pickup.";

export function passageFixture() {
  const query = "Tool lending in the sample district";
  const now = "2026-02-03T10:00:00Z";
  const session: ResearchSession = {
    id: "a".repeat(32), query, keywords: [], mode: "standard", status: "completed",
    createdAt: now, updatedAt: now, agents: createEmptyAgentsRecord(), citations: [],
  };
  const market = generateMockMarketSizer(query, []);
  market.marketSize.sources = ["page"];
  const competitors = generateMockCompetitorAnalyst(query, []);
  competitors.competitors = competitors.competitors.slice(0, 2);
  competitors.competitors[0].citations = ["page"];
  competitors.competitors[1].citations = [];
  const pain = generateMockPainDetective(query, []);
  pain.painPoints = pain.painPoints.slice(0, 1);
  pain.painPoints[0].citations = ["page"];

  for (const output of [market, competitors, pain]) {
    const source = {
      agent: output.agent, id: "page", title: "Tool library pilot", url,
      snippet: output === pain ? feedback : inventory, confidence: "high" as const, accessedAt: now,
    };
    output.citations = [source];
    const retrieved = canonicalizeRetrievedSources([{ ...source, retrievedAt: now }], output.agent, now);
    const { output: recorded } = allowlistAgentOutput(output, retrieved, output === competitors ? "compatible" : "strict");
    session.agents[output.agent] = { id: output.agent, status: "done", progress: 100, currentStep: "Done", output: recorded };
  }
  // Session and legacy history source lists retain one row per URL.
  session.citations = session.agents["market-sizer"].output!.citations;
  const commonId = session.citations[0].id;
  const aliasId = session.agents["competitor-analyst"].output!.citations[0].id;
  expect(session.agents["pain-detective"].output!.citations[0].id).toBe(commonId);
  expect(aliasId).not.toBe(commonId);
  return { session, commonId, aliasId, inventory, feedback };
}

export function expectPassageLinks(index: ResearchExport["citationIndex"] | undefined, commonId: string, aliasId: string) {
  expect(index).toBeDefined();
  if (!index) throw new Error("Missing citation index");
  expect(index.passages).toHaveLength(2);
  const inventoryIndex = index.passages.findIndex(passage => passage.snippet === inventory);
  const feedbackIndex = index.passages.findIndex(passage => passage.snippet === feedback);
  expect(index.passages[inventoryIndex]).toMatchObject({
    url, references: expect.arrayContaining([
      { agent: "market-sizer", citationId: commonId }, { agent: "competitor-analyst", citationId: aliasId },
    ]),
  });
  expect(index.passages[inventoryIndex].references).toHaveLength(2);
  expect(index.passages[feedbackIndex]).toMatchObject({ url, references: [{ agent: "pain-detective", citationId: commonId }] });
  for (const [agent, path, citationId, position] of [
    ["market-sizer", "/marketSize", commonId, inventoryIndex],
    ["competitor-analyst", "/competitors/0", aliasId, inventoryIndex],
    ["pain-detective", "/painPoints/0", commonId, feedbackIndex],
  ] as const) {
    expect(index.items.find(item => item.agent === agent && item.path === path)).toMatchObject({
      status: "cited", references: [{ citationId, status: "recorded", passageIndexes: [position] }],
    });
  }
  expect(index.items).toContainEqual(expect.objectContaining({
    agent: "competitor-analyst", path: "/competitors/1", status: "uncited", references: [],
  }));
}
