"use client";

// GLOBAL-ELITE-STATUS-v1: the member's status in the global header (mounted by components/Nav.tsx, so it appears on every page).
//   useMembershipBadge(userId)  asks /api/me/membership: on mount, on every route change, and when the tab regains focus or becomes
//                               visible - but never more than once a minute (the server caches the answer for 60 s anyway).
//   <MembershipBadge/>          shows FREE (+ Explore ELITE), ⚜ ELITE, or EXPIRED (+ Renew). Nothing while loading, on a failed
//                               request, for a suspended member or when the plan could not be verified.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/i18n";
import { badgeFor, shouldRefresh, type BadgeKind, type MembershipBadgeData } from "@/lib/membershipBadge";

export function useMembershipBadge(userId: string | null | undefined): MembershipBadgeData | null {
  const pathname = usePathname();
  // The answer is stored with the user it belongs to, so a different account on the same tab never sees the previous badge.
  const [state, setState] = useState<{ uid: string; badge: MembershipBadgeData | null } | null>(null);
  const lastFetchAt = useRef(0);
  const latest = useRef(0);

  const load = useCallback(async (uid: string) => {
    if (!shouldRefresh(Date.now(), lastFetchAt.current)) return;
    lastFetchAt.current = Date.now();
    const mine = ++latest.current;
    let badge: MembershipBadgeData | null = null;
    let failed = true;
    try {
      const res = await fetch("/api/me/membership", { cache: "no-store" });
      if (res.ok) {
        badge = badgeFor(await res.json());
        failed = false;
      }
    } catch {
      /* no badge */
    }
    if (failed) lastFetchAt.current = 0; // a failed request may be retried on the next trigger; a real answer (even "no badge") waits a minute
    if (mine === latest.current) setState({ uid, badge });
  }, []);

  // Mount, sign-in and every route change.
  useEffect(() => {
    lastFetchAt.current = 0;
    if (!userId) {
      latest.current++;
      return;
    }
    void load(userId);
  }, [userId, load]);
  useEffect(() => {
    if (userId) void load(userId);
  }, [pathname, userId, load]);

  // Coming back to the tab.
  useEffect(() => {
    if (!userId) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void load(userId);
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId, load]);

  return userId && state && state.uid === userId ? state.badge : null;
}

const CHIP: Record<BadgeKind, string> = {
  free: "border-line bg-surface-raised/60 text-text-muted",
  elite: "border-gold/40 bg-gold/10 text-gold",
  expired: "border-bear/40 bg-bear/10 text-bear",
};

export default function MembershipBadge({ badge, variant, className = "" }: { badge: MembershipBadgeData | null; variant: "nav" | "menu"; className?: string }) {
  const { t } = useLanguage();
  if (!badge) return null;
  const label = t(`membershipBadge.${badge.kind}`);
  const action = badge.action;
  const actionLabel = action ? t(`membershipBadge.${action.labelKey}`) : "";
  const chip = `shrink-0 whitespace-nowrap rounded-full border font-semibold ${CHIP[badge.kind]}`;

  if (variant === "menu") {
    return (
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`} data-membership={badge.kind}>
        <span className={`${chip} inline-flex items-center gap-1.5 px-3 py-1.5 text-sm`}>
          {badge.kind === "elite" ? "⚜ " : ""}
          {label}
        </span>
        {action && (
          <Link href={action.href} className="text-sm font-medium text-gold underline-offset-2 hover:underline">
            {actionLabel}
          </Link>
        )}
      </div>
    );
  }

  // Desktop header. From lg the action is spelled out; below lg (icon-only navigation) the whole chip is the link.
  if (action) {
    return (
      <Link
        href={action.href}
        title={actionLabel}
        aria-label={`${label} - ${actionLabel}`}
        data-membership={badge.kind}
        className={`${chip} group inline-flex items-center gap-2 px-2.5 py-1 text-xs transition-colors hover:border-gold/60 ${className}`}
      >
        <span>{label}</span>
        <span className="hidden border-s border-line ps-2 font-semibold text-gold group-hover:underline lg:inline">{actionLabel}</span>
      </Link>
    );
  }
  return (
    <span title={label} aria-label={label} data-membership={badge.kind} className={`${chip} inline-flex items-center px-2 py-1 text-xs md:px-3 ${className}`}>
      {"⚜"}
      <span className="hidden md:inline">{" "}{label}</span>
    </span>
  );
}
