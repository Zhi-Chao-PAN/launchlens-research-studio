import { buildCitationIndex, type CitationIndex } from "./citation-index";
import { isValidationLedger } from "@/lib/research/ledger-guards";
import type { ResearchRun } from "@/lib/research/storage";
import type { SynthesisOutput } from "@/lib/research/synthesis-parser";
import { agentIdsByOrder, type AgentId } from "@/lib/schema/research-schema";

interface HistoryExportMetadata {
  version: 1;
  /** Full means all six agent outputs are present, independently of verification. */
  scope: "full_dossier" | "partial_dossier" | "summary_only" | "record_only" | "unrecognized_dossier";
  savedAgentIds: AgentId[];
  validationRecord: "structural_ledger" | "deep_ledger" | "not_recorded" | "unrecognized";
}

function describeSavedRecord(run: ResearchRun): HistoryExportMetadata {
  const dossier = run.dossier;
  if (!dossier) {
    return {
      version: 1,
      scope: run.result?.trim() ? "summary_only" : "record_only",
      savedAgentIds: [],
      validationRecord: "not_recorded",
    };
  }
  if (dossier.version !== 1 || !dossier.agents || typeof dossier.agents !== "object" || Array.isArray(dossier.agents)) {
    return { version: 1, scope: "unrecognized_dossier", savedAgentIds: [], validationRecord: "unrecognized" };
  }
  const agents = agentIdsByOrder();
  const savedAgentIds = agents.filter(id => dossier.agents[id]?.output?.agent === id);
  let validationRecord: HistoryExportMetadata["validationRecord"] = "not_recorded";
  if (dossier.validation != null) {
    validationRecord = "unrecognized";
    if (isValidationLedger(dossier.validation)) {
      validationRecord = dossier.validation.version === 1 ? "structural_ledger" : "deep_ledger";
    }
  }
  return {
    version: 1,
    scope: savedAgentIds.length === agents.length ? "full_dossier" : "partial_dossier",
    savedAgentIds,
    validationRecord,
  };
}

function includeSavedExcerpts(sources: ResearchRun["sources"], passages: CitationIndex["passages"]) {
  if (!Array.isArray(sources) || !sources.length) return sources;
  const excerptsByUrl = new Map<string, Set<string>>();
  for (const source of sources) {
    if (typeof source?.url !== "string" || !source.url.trim()) continue;
    const excerpts = excerptsByUrl.get(source.url) ?? new Set<string>();
    if (typeof source.snippet === "string") excerpts.add(source.snippet.trim());
    excerptsByUrl.set(source.url, excerpts);
  }

  const expanded = [...sources];
  for (const { url, title, snippet } of passages) {
    if (!url) continue;
    const excerpts = excerptsByUrl.get(url);
    const text = snippet.trim();
    if (excerpts && text && !excerpts.has(text)) {
      expanded.push({ title, url, snippet });
      excerpts.add(text);
    }
  }
  return expanded;
}

/** Keep the historical download's two legacy shapes and attach the archive as stored. */
export function buildHistoricalJsonExport(run: ResearchRun, synthesis: SynthesisOutput | null) {
  const historyExport = describeSavedRecord(run);
  const hasSavedDossier = historyExport.scope === "partial_dossier" || historyExport.scope === "full_dossier";
  const citationIndex = hasSavedDossier
    ? buildCitationIndex(Object.fromEntries(historyExport.savedAgentIds.map(id => [id, run.dossier?.agents[id].output])))
    : undefined;
  return {
    query: run.query,
    keywords: synthesis ? run.keywords ?? [] : run.keywords,
    sources: citationIndex ? includeSavedExcerpts(run.sources, citationIndex.passages) : run.sources,
    provider: run.provider,
    model: run.model,
    createdAt: run.createdAt,
    durationMs: run.durationMs,
    status: run.status,
    mode: run.mode,
    result: run.result,
    // An existing summary download does not expose the ID used to read a run.
    ...(synthesis ? { synthesis } : { id: run.id, agent: run.agent, error: run.error }),
    ...(run.dossier === undefined ? {} : { dossier: run.dossier }),
    ...(citationIndex ? { citationIndex } : {}),
    historyExport,
  };
}
