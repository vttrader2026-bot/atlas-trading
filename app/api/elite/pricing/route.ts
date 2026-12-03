import { NextResponse } from "next/server";
import { establishPromoStart } from "@/lib/elitePromoStore";
import { promoState } from "@/lib/elitePricing";

export const dynamic = "force-dynamic";

/**
 * GET (public): whether the annual offer is available, and when it ends. The first successful call after the offer is
 * published records its start time in Redis (once). If the time cannot be read or recorded, the offer is reported as
 * unavailable, and the payment API refuses annual requests the same way.
 */
export async function GET() {
  const now = Date.now();
  const state = promoState(await establishPromoStart(now), now);
  return NextResponse.json(
    { annual: { available: state.active, endsAt: state.active ? state.endsAt : null }, serverNow: now },
    { headers: { "Cache-Control": "no-store" } },
  );
}
