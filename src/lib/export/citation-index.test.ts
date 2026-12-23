import { expect, it } from "vitest";
import {
  generateMockCompetitorAnalyst, generateMockMarketSizer, generateMockPainDetective,
} from "@/lib/providers/mock-provider";
import type { AgentId, SourceCitation } from "@/lib/schema/research-schema";
import { buildCitationIndex } from "./citation-index";

const catalogUrl = "https://example.org/catalog#annual";
const first = "The annual catalog lists four seats.";
const second = "The monthly catalog lists three seats.";

function cite(agent: AgentId, id: string, snippet: string, url?: string): SourceCitation {
  return { agent, id, snippet, url, title: "Sample catalog", accessedAt: "2025-01-01", confidence: "low" };
}

it("preserves separate passages on one page and all aliases of the exact same passage", () => {
  const market = generateMockMarketSizer("Catalog survey", []);
  const competitor = generateMockCompetitorAnalyst("Catalog survey", []);
  const excerpt = `  ${first}\n\n${"Annual rows. ".repeat(50)}\n`;
  market.citations = [
    cite(market.agent, "annual", excerpt, catalogUrl),
    cite(market.agent, "annual", excerpt.trim(), catalogUrl),
    cite(market.agent, "alias", excerpt.trim(), catalogUrl),
    cite(market.agent, "monthly", second, catalogUrl),
    cite(market.agent, "appendix", excerpt, "https://example.org/catalog#appendix"),
  ];
  market.marketSize.sources = ["monthly", "alias", "appendix", "monthly"];
  competitor.citations = [cite(competitor.agent, "their-annual", excerpt.trim(), catalogUrl)];
  competitor.competitors = [{ ...competitor.competitors[0], citations: ["their-annual"] }];

  const { passages, items } = buildCitationIndex({ [competitor.agent]: competitor, [market.agent]: market });
  expect(passages.map(p => p.snippet)).toEqual([excerpt, second, excerpt]);
  expect(passages[0]).toEqual({
    title: "Sample catalog", url: catalogUrl, snippet: excerpt,
    references: [
      { agent: market.agent, citationId: "annual" },
      { agent: market.agent, citationId: "alias" },
      { agent: competitor.agent, citationId: "their-annual" },
    ],
  });
  expect(items).toEqual([
    { agent: market.agent, path: "/marketSize", status: "cited", references: [
      { citationId: "monthly", status: "recorded", passageIndexes: [1] },
      { citationId: "alias", status: "recorded", passageIndexes: [0] },
      { citationId: "appendix", status: "recorded", passageIndexes: [2] },
    ] },
    { agent: competitor.agent, path: "/competitors/0", status: "cited", references: [
      { citationId: "their-annual", status: "recorded", passageIndexes: [0] },
    ] },
  ]);
});

it("assigns no passage to unresolved, ambiguous and excerpt-free references", () => {
  const market = generateMockMarketSizer("Catalog survey", []);
  const pain = generateMockPainDetective("Catalog survey", []);
  market.citations = [
    cite(market.agent, "local", first, catalogUrl), cite(market.agent, "local", second, catalogUrl),
    cite(market.agent, "incomplete", "", catalogUrl), cite(market.agent, "incomplete", first, catalogUrl),
    cite(market.agent, "link-only", "   ", catalogUrl),
  ];
  market.marketSize.sources = ["local", "incomplete", "link-only", "pain-only"];
  pain.citations = [cite(pain.agent, "pain-only", first, catalogUrl)];
  pain.painPoints = [{ ...pain.painPoints[0], citations: [] }];

  const { passages, items } = buildCitationIndex({ [market.agent]: market, [pain.agent]: pain });
  expect(passages.map(p => p.snippet)).toEqual([first, second]);
  expect(items[0].references).toEqual([
    { citationId: "local", status: "ambiguous", passageIndexes: [] },
    { citationId: "incomplete", status: "ambiguous", passageIndexes: [] },
    { citationId: "link-only", status: "missing_excerpt", passageIndexes: [] },
    { citationId: "pain-only", status: "unresolved", passageIndexes: [] },
  ]);
  expect(items[1]).toEqual({ agent: pain.agent, path: "/painPoints/0", status: "uncited", references: [] });
});

it("keeps URL-free excerpts attached to their own agent and raw citation ID", () => {
  const market = generateMockMarketSizer("Catalog survey", []);
  const pain = generateMockPainDetective("Catalog survey", []);
  market.citations = [cite(market.agent, "note", first), cite(market.agent, "other-note", first)];
  market.marketSize.sources = ["other-note"];
  pain.citations = [cite(pain.agent, "note", first)];
  pain.painPoints = [{ ...pain.painPoints[0], citations: ["note"] }];

  const { passages, items } = buildCitationIndex({ [market.agent]: market, [pain.agent]: pain });
  expect(passages.map(p => p.references)).toEqual([
    [{ agent: market.agent, citationId: "note" }],
    [{ agent: market.agent, citationId: "other-note" }],
    [{ agent: pain.agent, citationId: "note" }],
  ]);
  expect(passages.every(p => p.url === undefined)).toBe(true);
  expect(items.map(i => i.references)).toEqual([
    [{ citationId: "other-note", status: "recorded", passageIndexes: [1] }],
    [{ citationId: "note", status: "recorded", passageIndexes: [2] }],
  ]);
});

it("uses the original row positions and tolerates incomplete archived arrays", () => {
  const saved = {
    "market-sizer": { agent: "pain-detective", citations: [cite("pain-detective", "wrong-slot", first)] },
    "competitor-analyst": { agent: "competitor-analyst", competitors: "missing list" },
    "pain-detective": {
      agent: "pain-detective", citations: null,
      painPoints: [null, { citations: null }, { citations: ["lost"] }, {}, { citations: [null, " "] }],
    },
  };
  const index = buildCitationIndex(JSON.parse(JSON.stringify(saved)));
  expect(index).toEqual({
    passages: [],
    items: [
      { agent: "pain-detective", path: "/painPoints/1", status: "not_recorded", references: [] },
      { agent: "pain-detective", path: "/painPoints/2", status: "cited", references: [
        { citationId: "lost", status: "unresolved", passageIndexes: [] },
      ] },
      { agent: "pain-detective", path: "/painPoints/3", status: "not_recorded", references: [] },
      { agent: "pain-detective", path: "/painPoints/4", status: "not_recorded", references: [] },
    ],
  });
});
