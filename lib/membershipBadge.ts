// GLOBAL-ELITE-STATUS-v1: what the header shows for the signed-in member. Pure (no I/O, no React): it only maps the answer of
// GET /api/me/membership to a badge, so the rules are easy to test. The membership rules themselves live in lib/entitlementRules.ts.
export type BadgeKind = "free" | "elite" | "expired";
export type BadgeAction = { href: string; labelKey: "explore" | "renew" };
export type MembershipBadgeData = { kind: BadgeKind; action: BadgeAction | null };

export const EXPLORE_HREF = "/elite";
/** Renewal is the ordinary /elite payment form: approval adds time after the current end date. */
export const RENEW_HREF = "/elite#subscribe";
/** Same as the server's entitlement cache (ENTITLEMENT_FRESH_MS): asking more often than this cannot return anything newer. */
export const MIN_REFRESH_MS = 60_000;

export const shouldRefresh = (now: number, lastFetchAt: number, force = false): boolean => force || !(now - lastFetchAt < MIN_REFRESH_MS);

/**
 * Anything unexpected shows NO badge: an unknown or unverifiable membership must never be shown as FREE.
 *  free              -> FREE + Explore ELITE
 *  active, unlimited -> ELITE (no action; unlimited members never renew)
 *  expired           -> EXPIRED + Renew
 *  suspended         -> nothing
 * Only answers the server could confirm count: "verified", "cached" and "stale" (a verified ELITE record kept while Clerk is
 * unreachable). "unverified" (plan unknown) and "anonymous" show nothing.
 */
export function badgeFor(data: unknown): MembershipBadgeData | null {
  if (typeof data !== "object" || data === null) return null;
  const { state, status } = data as { state?: unknown; status?: unknown };
  if (status !== "verified" && status !== "cached" && status !== "stale") return null;
  switch (state) {
    case "free":
      return { kind: "free", action: { href: EXPLORE_HREF, labelKey: "explore" } };
    case "active":
    case "unlimited":
      return { kind: "elite", action: null };
    case "expired":
      return { kind: "expired", action: { href: RENEW_HREF, labelKey: "renew" } };
    default:
      return null;
  }
}
