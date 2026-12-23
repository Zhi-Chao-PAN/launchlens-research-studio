// Notification navigation — share validated report destinations across both channels.
import type { AppNotification } from './notification-store';
import { isValidResearchRunId } from './run-id-validation';

export const OPEN_RESEARCH_NOTIFICATION = 'launchlens-open-research-notification';

/** A notification can select a single report, never a caller-provided URL. */
export function researchNotificationHref(runId: unknown): string | undefined {
  return isValidResearchRunId(runId) ? '/research/' + runId : undefined;
}

/** Reject conflicting stored IDs while preserving legacy link-only entries. */
export function notificationHref({ type, link, metadata }: AppNotification): string | undefined {
  if (type === 'research-complete' || type === 'research-failed') {
    const legacyId = typeof link === 'string' && link.startsWith('/research/')
      ? link.slice('/research/'.length) : undefined;
    const href = researchNotificationHref(metadata?.runId === undefined ? legacyId : metadata.runId);
    return link === undefined || link === href ? href : undefined;
  }
  if (typeof link !== 'string' || !link.startsWith('/') || link.startsWith('//') || /[\\\r\n\t]/.test(link)) {
    return undefined;
  }
  return link;
}
