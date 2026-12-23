import type { SourceCitation } from "@/lib/schema/research-schema";
import { parseSafeExternalUrl } from "@/lib/security/safe-external-url";
import { recordedReferenceIds, savedPassage } from "./citation-index";

export function markdownText(value: string): string {
  return value.trim().replace(/\s+/g, " ")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replace(/([\\`*_\[\]])/g, "\\$1");
}

export function markdownSourceUrl(value: unknown): string | undefined {
  const destination = parseSafeExternalUrl(value);
  if (!destination || typeof value !== "string") return undefined;
  // A fragment can pinpoint the passage within a long report.
  destination.hash = new URL(value).hash;
  return destination.href.replaceAll("(", "%28").replaceAll(")", "%29");
}

function citationId(id: string): string {
  if (!id) return "(missing ID)";
  return id.includes("`") ? markdownText(id) : `\`${id}\``;
}

/** Resolve only the explicit IDs on this item, within its own agent's catalog. */
export function formatItemSources(ids?: readonly string[], citations: readonly SourceCitation[] = []): string {
  const references = recordedReferenceIds(ids);
  if (!references) return "**Reported sources:** Item-level references were not recorded.";
  if (!references.length) return "**Reported sources:** No source cited for this item.";

  const labels = references.map(id => {
    const index = citations.findIndex(source => source.id === id);
    if (index < 0) return `Unresolved ID ${citationId(id)}`;
    const source = citations[index];
    const passage = savedPassage(source.agent, source);
    const conflicting = citations.some((other, i) =>
      i > index && other.id === id && savedPassage(source.agent, other).key !== passage.key
    );
    if (conflicting) {
      return `Ambiguous ID ${citationId(id)}`;
    }
    const title = markdownText(source.title) || "Untitled source";
    const missingExcerpt = passage.snippet.trim() ? "" : " — no excerpt recorded";
    return `Source ${index + 1} · ${title} (${citationId(id)})${missingExcerpt}`;
  });
  return `**Reported sources:** ${labels.join(" · ")}`;
}

export function formatSourceList(citations: readonly SourceCitation[]): string {
  if (!citations?.length) return "_No citations_";
  return citations.map((source, index) => {
    const title = markdownText(source.title) || "Untitled source";
    const url = markdownSourceUrl(source.url);
    const label = url ? `[${title}](${url})` : title;
    const excerpt = source.snippet?.trim() ? markdownText(source.snippet) : "_No excerpt recorded._";
    const marker = `${index + 1}. `;
    return `${marker}${label} (${citationId(source.id)}) · Reported confidence: ${source.confidence}\n\n${" ".repeat(marker.length)}> ${excerpt}`;
  }).join("\n\n");
}
