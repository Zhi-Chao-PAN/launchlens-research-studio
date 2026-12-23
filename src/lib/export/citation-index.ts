import { agentIdsByOrder, type AgentId, type AgentOutput, type SourceCitation } from "@/lib/schema/research-schema";

interface Passage {
  url?: string;
  title: string;
  snippet: string;
  references: { agent: AgentId; citationId: string }[];
}

export interface ItemReference {
  citationId: string;
  status: "recorded" | "missing_excerpt" | "unresolved" | "ambiguous";
  passageIndexes: number[];
}

interface CitedItem {
  agent: AgentId;
  path: string;
  status: "cited" | "uncited" | "not_recorded";
  references: ItemReference[];
}

export interface CitationIndex {
  passages: Passage[];
  items: CitedItem[];
}

// Each local ID may have several distinct records. A record without an
// excerpt still participates in disambiguation, but has no passage index.
type SavedCitation = Pick<SourceCitation, "title" | "url" | "snippet" | "id">;
type LocalCatalog = Map<string, Map<string, number | undefined>>;

/** A URL identifies a location, while the recorded excerpt identifies the passage there. */
export function savedPassage(agent: AgentId, citation: SavedCitation) {
  const snippet = typeof citation.snippet === "string" ? citation.snippet : "";
  const text = snippet.trim();
  const url = typeof citation.url === "string" && citation.url.trim() ? citation.url : undefined;
  const key = JSON.stringify(url ? [url, text] : [agent, citation.id, text]);
  return { key, url, snippet };
}

function collectPassages(
  agent: AgentId,
  citations: SavedCitation[],
  passages: Passage[],
  indexByPassage: Map<string, number>,
): LocalCatalog {
  const catalog: LocalCatalog = new Map();
  if (!Array.isArray(citations)) return catalog;

  for (const citation of citations) {
    if (typeof citation?.id !== "string" || !citation.id.trim()) continue;
    const { id } = citation;
    const { key, url, snippet } = savedPassage(agent, citation);
    const records = catalog.get(id) ?? new Map<string, number | undefined>();
    if (records.has(key)) continue;
    let index = indexByPassage.get(key);
    if (snippet.trim()) {
      if (index === undefined) {
        index = passages.length;
        indexByPassage.set(key, index);
        passages.push({
          ...(url === undefined ? {} : { url }),
          title: typeof citation.title === "string" ? citation.title : "",
          snippet,
          references: [],
        });
      }
      passages[index].references.push({ agent, citationId: id });
    }
    records.set(key, index);
    catalog.set(id, records);
  }
  return catalog;
}

function resolveReference(citationId: string, catalog: LocalCatalog): ItemReference {
  const records = catalog.get(citationId);
  if (!records) return { citationId, status: "unresolved", passageIndexes: [] };
  if (records.size > 1) return { citationId, status: "ambiguous", passageIndexes: [] };
  const [index] = records.values();
  return index === undefined
    ? { citationId, status: "missing_excerpt", passageIndexes: [] }
    : { citationId, status: "recorded", passageIndexes: [index] };
}

/** An explicitly empty list and a missing field have different archival meanings. */
export function recordedReferenceIds(ids: unknown): string[] | undefined {
  if (!Array.isArray(ids)) return undefined;
  const citationIds = ids.filter((id): id is string => typeof id === "string" && Boolean(id.trim()));
  if (ids.length > 0 && citationIds.length === 0) return undefined;
  return [...new Set(citationIds)];
}

function item(agent: AgentId, path: string, ids: unknown, catalog: LocalCatalog): CitedItem {
  const citationIds = recordedReferenceIds(ids);
  if (!citationIds) return { agent, path, status: "not_recorded", references: [] };
  const references = citationIds.map(id => resolveReference(id, catalog));
  return { agent, path, status: references.length ? "cited" : "uncited", references };
}

function isItem(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Resolve against the agent's own catalog, even if another agent reused an ID. */
export function createReferenceResolver(agent: AgentId, citations: SavedCitation[]) {
  const passages: Passage[] = [];
  const catalog = collectPassages(agent, citations, passages, new Map());
  return (id: string) => resolveReference(id, catalog);
}

export function buildCitationIndex(outputs: Partial<Record<AgentId, AgentOutput | null | undefined>>): CitationIndex {
  const passages: Passage[] = [];
  const items: CitedItem[] = [];
  const indexByPassage = new Map<string, number>();
  for (const agent of agentIdsByOrder()) {
    const output = outputs[agent];
    if (!output || output.agent !== agent) continue;
    const catalog = collectPassages(agent, output.citations, passages, indexByPassage);
    if (output.agent === "market-sizer" && isItem(output.marketSize)) {
      items.push(item(agent, "/marketSize", output.marketSize.sources, catalog));
    } else if (output.agent === "competitor-analyst" || output.agent === "pain-detective") {
      const [section, rows] = output.agent === "competitor-analyst"
        ? ["competitors", output.competitors] as const
        : ["painPoints", output.painPoints] as const;
      if (!Array.isArray(rows)) continue;
      rows.forEach((row, index) => {
        if (isItem(row)) items.push(item(agent, `/${section}/${index}`, row.citations, catalog));
      });
    }
  }
  return { passages, items };
}
