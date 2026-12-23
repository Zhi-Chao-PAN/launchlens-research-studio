import { isValidationLedger } from "@/lib/research/ledger-guards";
import type { ResearchRun } from "@/lib/research/storage";
import { AGENT_METADATA, agentIdsByOrder } from "@/lib/schema/research-schema";
import { formatSavedReferences, formatStoredSummary, type SavedSource } from "./history-summary";
import { formatAgentMarkdown, formatEvidenceScope } from "./markdown-formatter";
import { markdownText } from "./markdown-sources";

type HistoricalMarkdownRun = Pick<ResearchRun, "id" | "query"> &
  Partial<Omit<ResearchRun, "id" | "query" | "sources">> & { sources?: readonly SavedSource[] };

function referenceKey(source: SavedSource): string {
  return JSON.stringify([source.title, source.url || "", source.snippet || ""]);
}

/** Format the record as saved. Historical dossiers have outputs, but no per-agent lifecycle. */
export function historicalReportMarkdown(run: HistoricalMarkdownRun): string {
  const created = typeof run.createdAt === "number" ? new Date(run.createdAt) : undefined;
  const metadata = [
    `**Run ID:** ${markdownText(run.id)}`,
    run.status && `**Status:** ${run.status}`,
    created && Number.isFinite(created.getTime()) && `**Created:** ${created.toISOString()}`,
    typeof run.durationMs === "number" && Number.isFinite(run.durationMs) && `**Duration:** ${run.durationMs} ms`,
    run.provider && `**Provider:** ${markdownText(run.provider)}`,
    run.model && `**Model:** ${markdownText(run.model)}`,
    run.mode && `**Mode:** ${run.mode}`,
    run.keywords?.length && `**Keywords:** ${run.keywords.map(markdownText).join(", ")}`,
  ].filter(Boolean).join("  \n");
  const sections = [`# ${markdownText(run.query)}`, metadata];
  const dossier = run.dossier;
  if (!dossier || dossier.version !== 1 || !dossier.agents) {
    sections.push(dossier
      ? "The saved agent dossier could not be read. Item-level sources and verification are unavailable."
      : "This history record has no saved agent dossier. Item-level source links and verification results were not saved.");
    if (run.provider?.toLowerCase() === "mock") sections.push("_Illustrative summary from a mock run._");
    sections.push(formatStoredSummary(run.result, run.sources));
    return sections.join("\n\n");
  }

  const validation = isValidationLedger(dossier.validation) ? dossier.validation : undefined;
  sections.push(formatEvidenceScope(validation));
  if (dossier.validation && !validation) sections.push("The saved verification record could not be read.");
  if (dossier.degraded) sections.push("The saved dossier records a fallback during this run.");

  const reported = new Set<string>();
  const missing: string[] = [];
  let hasSynthesis = false;
  for (const id of agentIdsByOrder()) {
    const entry = dossier.agents[id];
    const output = entry?.output;
    if (output?.agent !== id) {
      missing.push(AGENT_METADATA[id].name);
      continue;
    }
    const provider = entry.resolvedProviderId || run.provider;
    try {
      sections.push(formatAgentMarkdown(output, validation, entry.degraded || provider?.toLowerCase() === "mock"));
    } catch {
      // An older or damaged section should not hide the other saved agents.
      sections.push(`The saved ${AGENT_METADATA[id].name} output could not be read.`);
      continue;
    }
    for (const citation of output.citations ?? []) reported.add(referenceKey(citation));
    if (id === "synthesis") hasSynthesis = true;
  }
  if (missing.length) sections.push(`Agent outputs unavailable in this record: ${missing.join(", ")}.`);
  if (!hasSynthesis && run.result?.trim()) {
    sections.push("## Separately saved summary", formatStoredSummary(run.result, run.sources));
  } else {
    const extraSources = run.sources?.filter(source => source && !reported.has(referenceKey(source)));
    if (extraSources?.length) sections.push(formatSavedReferences(extraSources));
  }
  return sections.join("\n\n");
}
