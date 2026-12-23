// NotificationNavigation — route desktop clicks through the mounted App Router.
'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { OPEN_RESEARCH_NOTIFICATION, researchNotificationHref } from '@/lib/research/notification-navigation';

/** Listens for clicks only. Mounting this never requests permission or starts polling. */
export function NotificationNavigation() {
  const router = useRouter();
  useEffect(() => {
    function openReport(event: Event) {
      if (!(event instanceof CustomEvent) || event.defaultPrevented || !event.cancelable) return;
      const href = researchNotificationHref(event.detail?.runId);
      if (!href) return;
      // Consume the click exactly once, including overlapping mounts.
      event.preventDefault();
      if (window.location.pathname !== href) router.push(href);
    }
    window.addEventListener(OPEN_RESEARCH_NOTIFICATION, openReport);
    return () => window.removeEventListener(OPEN_RESEARCH_NOTIFICATION, openReport);
  }, [router]);
  return null;
}
