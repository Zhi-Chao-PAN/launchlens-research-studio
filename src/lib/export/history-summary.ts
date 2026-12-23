import { parseStoredResultObject } from "@/lib/research/synthesis-parser";
import { markdownSourceUrl, markdownText } from "./markdown-sources";

export type SavedSource = { title: string; url?: string; snippet?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function storedText(value: unknown): string {
  return typeof value === "string" ? markdownText(value) : "";
}

function formatEntries(
  value: unknown,
  fields: ReadonlyArray<readonly [string, string]>,
): string {
  if (!Array.isArray(value)) return "";
  return value.flatMap((item) => {
    if (typeof item === "string" && item.trim()) return [`- ${markdownText(item)}`];
    if (!isRecord(item)) return [];
    const details: string[] = [];
    for (const [key, label] of fields) {
      const saved = item[key];
      const text = key === "supportingAgents" && Array.isArray(saved)
        ? saved.map(storedText).filter(Boolean).join(", ")
        : storedText(saved);
      if (text) details.push(label ? `**${label}:** ${text}` : text);
    }
    return details.length ? [`- ${details.join("  \n  ")}`] : [];
  }).join("\n");
}

function savedReference(value: unknown): string {
  if (!isRecord(value)) return "";
  const href = markdownSourceUrl(value.url);
  const title = storedText(value.title);
  const snippet = storedText(value.snippet);
  const id = storedText(value.id);
  const confidence = storedText(value.confidence);
  if (!title && !href && !snippet && !id) return "";
  const label = href ? `[${title || "Source link"}](${href})` : title || "Saved reference";
  const metadata = [id && `ID: ${id}`, confidence && `Reported confidence: ${confidence}`]
    .filter(Boolean).join(" · ");
  return `- ${label}${metadata && ` (${metadata})`}${snippet ? `\n\n  > ${snippet}` : ""}`;
}

/** A reference saved on the run or synthesis has no implicit claim binding. */
export function formatSavedReferences(sources: readonly SavedSource[]): string {
  const references = [...new Set(sources.map(savedReference).filter(Boolean))];
  const content = references.length
    ? `Claim-level support was not recorded with these references.\n\n${references.join("\n\n")}`
    : "No references were saved with this summary.";
  return `## Saved references\n\n${content}`;
}

/** Historical rows can contain a partial synthesis, free text, or just sources. */
export function formatStoredSummary(result: string | undefined, sources: readonly SavedSource[] = []): string {
  const raw = result ?? "";
  const summary = parseStoredResultObject(raw);
  const sections: string[] = [];
  const add = (title: string, content: string) => {
    if (content) sections.push(`## ${title}\n\n${content}`);
  };
  if (summary) {
    add("Executive summary", storedText(summary.execSummary));
    const scores: string[] = [];
    for (const [key, label] of [["opportunityScore", "Opportunity score"], ["riskScore", "Risk score"]] as const) {
      const value = summary[key];
      const saved = typeof value === "number" && Number.isFinite(value) ? `${value}/100` : storedText(value);
      if (saved) scores.push(`- **${label}:** ${saved}`);
    }
    add("Reported scores", scores.join("\n"));
    add("Key insights", formatEntries(summary.keyInsights, [
      ["insight", ""], ["confidence", "Reported confidence"], ["supportingAgents", "Reported supporting agents"],
    ]));
    add("Opportunities", formatEntries(summary.topThreeOpportunities, [
      ["title", ""], ["description", ""], ["rationale", "Rationale"],
    ]));
    add("Risks", formatEntries(summary.topThreeRisks, [
      ["title", ""], ["description", ""], ["mitigation", "Mitigation"],
    ]));
    add("Recommended next step", storedText(summary.recommendedNextStep));
  }

  if (!sections.length) {
    const onlyEmptySummary = summary && Object.entries(summary).every(([key, value]) =>
      key === "citations" || key === "agent" || value === null || value === "" || (Array.isArray(value) && !value.length),
    );
    if (raw.trim() && !onlyEmptySummary && raw.trim() !== "[]") {
      // Keep free text verbatim, even when it contains its own Markdown fences.
      const fenceLength = (raw.match(/`+/g) ?? []).reduce((size, run) => Math.max(size, run.length + 1), 3);
      const fence = "`".repeat(fenceLength);
      add("Saved result", `${fence}text\n${raw}\n${fence}`);
    } else {
      add("Saved result", "No result text was saved.");
    }
  }
  const citations = Array.isArray(summary?.citations) ? summary.citations : [];
  sections.push(formatSavedReferences([...citations, ...sources]));
  return sections.join("\n\n");
}
