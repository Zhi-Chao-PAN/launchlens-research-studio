// JSON formatter for research reports
// Produces the versioned full-report format used by the Studio export actions.

import {
  agentIdsByOrder,
  type AgentId,
  type AgentOutput,
  type AgentState,
  type ResearchSession,
  type SourceCitation,
} from "@/lib/schema/research-schema";
import { buildCitationIndex, type CitationIndex } from "./citation-index";

export const EXPORT_SCHEMA_VERSION = "1.2.0";

type ExportAgentStatus = Pick<AgentState, "status" | "progress" | "currentStep" | "degraded" | "degradedReason"> & {
  hasOutput: boolean;
};

export interface ResearchExport {
  schemaVersion: string;
  exportedAt: string;
  source: "launchlens-research-studio";
  session: {
    id: string;
    query: string;
    keywords: string[];
    createdAt: string;
    updatedAt: string;
    status: ResearchSession["status"];
    mode?: ResearchSession["mode"];
    agentStatuses: Record<AgentId, ExportAgentStatus>;
  };
  meta: {
    completedAgents: AgentId[];
    totalCitations: number;
    highConfidenceCitations: number;
    mediumConfidenceCitations: number;
    lowConfidenceCitations: number;
  };
  notes?: {
    personalNote: string;
    tags: string[];
    rating: number;
    isStarred: boolean;
    isArchived: boolean;
    updatedAt?: number;
    lastOpenedAt?: number;
  };
  outputs: Record<AgentId, AgentOutput | null>;
  citations: (SourceCitation & { passageIndexes?: number[] })[];
  /** Present in v1.2 and later. Item references resolve within their own agent. */
  citationIndex?: CitationIndex;
  evidence?: ResearchSession["evidence"];
  validation?: ResearchSession["validation"];
}

export function getSessionOutputs(session: ResearchSession): Record<AgentId, AgentOutput | null> {
  const entries = agentIdsByOrder().map(id => [id, session.agents[id]?.output ?? null]);
  return Object.fromEntries(entries) as Record<AgentId, AgentOutput | null>;
}

function buildCitationCatalog(outputs: ResearchExport["outputs"], index: CitationIndex): ResearchExport["citations"] {
  const indexesById = new Map<string, number[]>();
  index.passages.forEach((passage, i) => {
    for (const id of new Set(passage.references.map(ref => ref.citationId))) {
      const indexes = indexesById.get(id);
      if (indexes) indexes.push(i);
      else indexesById.set(id, [i]);
    }
  });

  const byId = new Map<string, ResearchExport["citations"][number]>();
  for (const agent of agentIdsByOrder()) {
    const output = outputs[agent];
    if (output?.agent !== agent || !Array.isArray(output.citations)) continue;
    for (const source of output.citations) {
      if (typeof source?.id !== "string" || !source.id.trim()) continue;
      const row = byId.get(source.id);
      if (!row) {
        byId.set(source.id, { ...source, passageIndexes: indexesById.get(source.id) ?? [] });
        continue;
      }
      // Historical IDs can also be reused for different documents. A single
      // URL or excerpt is safe for an ID lookup only when its records agree.
      if (row.url !== source.url) {
        delete row.url;
        row.snippet = "";
      }
      const excerpt = typeof source.snippet === "string" ? source.snippet.trim() : "";
      if (typeof row.snippet !== "string" || row.snippet.trim() !== excerpt) row.snippet = "";
    }
  }
  return [...byId.values()];
}

export function buildResearchExport(
  session: ResearchSession,
  notes?: ResearchExport["notes"],
): ResearchExport {
  const outputs = getSessionOutputs(session);
  const completedAgents: AgentId[] = [];
  const agentStatuses: ResearchExport["session"]["agentStatuses"] = {} as ResearchExport["session"]["agentStatuses"];

  for (const [id, state] of Object.entries(session.agents) as [AgentId, ResearchSession["agents"][AgentId]][]) {
    agentStatuses[id] = {
      status: state.status,
      progress: state.progress,
      hasOutput: !!state.output,
      currentStep: state.currentStep,
      degraded: state.degraded,
      degradedReason: state.degradedReason,
    };
    if (state.status === "done" && state.output) {
      completedAgents.push(id);
    }
  }

  const citationIndex = buildCitationIndex(outputs);
  const uniqueCitations = buildCitationCatalog(outputs, citationIndex);

  const high = uniqueCitations.filter((c) => c.confidence === "high").length;
  const medium = uniqueCitations.filter((c) => c.confidence === "medium").length;
  const low = uniqueCitations.filter((c) => c.confidence === "low").length;

  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    source: "launchlens-research-studio",
    session: {
      id: session.id,
      query: session.query,
      keywords: session.keywords,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      status: session.status,
      mode: session.mode,
      agentStatuses,
    },
    meta: {
      completedAgents,
      totalCitations: uniqueCitations.length,
      highConfidenceCitations: high,
      mediumConfidenceCitations: medium,
      lowConfidenceCitations: low,
    },
    notes,
    outputs,
    citations: uniqueCitations,
    citationIndex,
    evidence: session.evidence,
    validation: session.validation,
  };
}

export function serializeJSON(exportData: ResearchExport, pretty = true): string {
  return JSON.stringify(exportData, null, pretty ? 2 : 0);
}
