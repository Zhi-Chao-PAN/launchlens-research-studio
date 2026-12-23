import { deriveDeterministicAdjudication } from "@/lib/research/deep-adjudication-policy";
import { findCurrentReviewClaim } from "@/lib/research/deep-validation";
import { isClaimAdjudication, isClaimReviewFinding } from "@/lib/research/ledger-guards";
import type {
  ClaimAdjudication,
  ClaimReviewFinding,
  ClaimReviewSource,
  CompetitorAnalystOutput,
  MarketSizerOutput,
  PainDetectiveOutput,
  ValidationLedger,
} from "@/lib/schema/research-schema";
import { formatSourceList, markdownText } from "./markdown-sources";

// A URL alone cannot explain an evidence verdict. Duplicate ledger IDs also
// cannot identify which excerpt the reviewer saw.
function usableReviewSources(sources: readonly ClaimReviewSource[]): Map<string, ClaimReviewSource> {
  const unique = new Map<string, ClaimReviewSource>();
  const seen = new Set<string>();
  for (const source of sources) {
    if (seen.has(source.id)) unique.delete(source.id);
    else if (source.snippet?.trim()) unique.set(source.id, source);
    seen.add(source.id);
  }
  return unique;
}

function formatReviewResult(
  result: ClaimAdjudication | ClaimReviewFinding,
  sources: ReadonlyMap<string, ClaimReviewSource>,
): string {
  const sections = "disposition" in result
    ? [`**Deep adjudication:** ${result.disposition.replaceAll("_", " ")}.`]
    : [
        `${result.pass === "claim_source_entailment" ? "Claim-to-source review" : "Independent corroboration"}: ${result.verdict.replaceAll("_", " ")}.`,
        `Reviewer rationale: ${markdownText(result.rationale)}`,
      ];
  for (const [label, ids] of [
    ["Supporting sources", result.supportingSourceIds],
    ["Contradicting sources", result.contradictingSourceIds],
  ] as const) {
    if (ids.length) sections.push(`**${label}:**\n\n${formatSourceList(ids.map((id) => sources.get(id)!))}`);
  }
  if ("limitations" in result) {
    sections.push(...result.limitations.map((item) => `- Limitation: ${markdownText(item)}`));
  }
  return sections.join("\n\n");
}

/** Describe only the bounded claim reviewed at this field and value. */
export function formatItemReview(
  output: MarketSizerOutput | CompetitorAnalystOutput | PainDetectiveOutput,
  fieldPath: string,
  validation?: ValidationLedger,
): string {
  if (!validation) return "Claim review unavailable.";
  if (validation.version === 1) return "Structural checks only. Claim support was not assessed.";

  const claim = findCurrentReviewClaim(output, fieldPath, validation.claims);
  if (!claim) return "No Deep review recorded for this value.";
  const matches = (result: ClaimAdjudication | ClaimReviewFinding) =>
    result.claimId === claim.id && result.claimValueHash === claim.valueHash;
  const scope = `**Claim under review:** ${markdownText(claim.text)}`;
  const adjudications = validation.adjudications.filter(matches);
  const findings = validation.findings.filter(matches);
  if (!adjudications.length && !findings.length) return `${scope}\n\nNo Deep review recorded for this value.`;

  const sources = usableReviewSources(validation.reviewSources);
  const claims = new Map([[claim.id, claim]]);
  const passes = new Set(validation.protocol.completedPassKinds);
  const incomplete = `${scope}\n\nReview evidence is incomplete for this claim.`;
  if (adjudications.length > 1 || new Set(findings.map((item) => item.pass)).size !== findings.length) {
    return incomplete;
  }
  // Use the same pass-specific evidence bindings and verdict rules as storage.
  // Check the excerpt separately: a record restored without its source cannot
  // substantiate the verdict in a standalone report.
  for (const finding of findings) {
    if (!isClaimReviewFinding(finding, claims, sources, passes)) return incomplete;
    const citedIds = [...finding.supportingSourceIds, ...finding.contradictingSourceIds];
    if (citedIds.some((id) => {
      const source = sources.get(id);
      return source?.agent !== claim.agentId ||
        (finding.pass === "claim_source_entailment" && source.origin === "independent_retrieval");
    })) return incomplete;
  }

  const adjudication = adjudications[0];
  if (adjudication) {
    if (!isClaimAdjudication(adjudication, claims, deriveDeterministicAdjudication(findings), passes)) {
      return incomplete;
    }
    return `${scope}\n\n${formatReviewResult(adjudication, sources)}`;
  }
  return [
    scope,
    "**Partial Deep review.** No adjudication recorded.",
    ...findings.map((finding) => formatReviewResult(finding, sources)),
  ].join("\n\n");
}
