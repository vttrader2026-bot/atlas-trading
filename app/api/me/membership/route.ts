// GLOBAL-ELITE-STATUS-v1: lets the header show the member's own membership status. Display only: every protected feature is
// still decided on the server by lib/entitlements.ts, and nothing here changes a membership.
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { getEntitlements } from "@/lib/entitlements";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * GET: { state, eliteUntil, status } for the signed-in member, and nothing else (no user id, no metadata, no plan limits).
 *  state:  free | active | unlimited | expired | suspended   (lib/entitlementRules.ts resolveMembership)
 *  status: verified | cached | stale | unverified            ("unverified" = the plan could not be confirmed, NOT "free")
 * Uses getEntitlements, so it shares its 60 second cache: calling this often does not add Clerk lookups.
 */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  const ent = await getEntitlements(userId);
  return NextResponse.json({ state: ent.membership.state, eliteUntil: ent.membership.eliteUntil, status: ent.status }, { headers: NO_STORE });
}
