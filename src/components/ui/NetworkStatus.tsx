"use client";

import { usePathname } from "next/navigation";
import { useLocale } from "@/lib/i18n/LocaleProvider";
import { useNetworkState } from "@/lib/hooks/use-network-state";

export function NetworkStatus() {
  const { isOnline, effectiveType } = useNetworkState();

  const { locale } = useLocale();
  const pathname = usePathname();
  if (isOnline) return null;
  if (pathname === "/review") {
    return (
      <div role="status" className="review-workspace order-first shrink-0 bg-amber-100 px-3 py-2 text-center text-sm text-amber-950">
        {locale === "zh-CN" ? "当前已离线，仍可打开文件并保存核对进度。" : "Offline. You can still open files and save your review."}
      </div>
    );
  }

  return (
    <div className="network-status-banner offline">
      <span className="network-status-icon">📡</span>
      <span className="network-status-text">
        You are offline. Some features may not work.
      </span>
      {effectiveType && (
        <span className="network-status-detail">
          Connection: {effectiveType}
        </span>
      )}
    </div>
  );
}

export function NetworkBadge() {
  const { isOnline, effectiveType } = useNetworkState();

  if (isOnline && effectiveType !== "slow-2g" && effectiveType !== "2g") {
    return null;
  }

  const badgeClass = isOnline ? "slow" : "offline";

  return (
    <span className={"network-badge " + badgeClass}>
      <span className="network-badge-dot" />
      {isOnline ? "Slow connection" : "Offline"}
    </span>
  );
}
