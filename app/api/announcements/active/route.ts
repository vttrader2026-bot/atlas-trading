// ANNOUNCE-v1: GET (public): the one announcement this viewer may see right now, or { announcement: null }.
// The server decides: audience (signed-out visitor, or verified Free member), schedule, enabled, and, for an announcement linked to the annual
// offer, whether the offer is really running. The offer is only READ (readPromoStart); this route can never start or change it.
import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { getEntitlements } from "@/lib/entitlements";
import { currentPromo } from "@/lib/elitePromoStore";
import { readAnnouncements } from "@/lib/announcementStore";
import { selectAnnouncement, toPublic, viewerAudience, type PromoView } from "@/lib/announcements";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const none = () => NextResponse.json({ announcement: null }, { headers: NO_STORE });

export async function GET() {
  try {
    const now = Date.now();
    const data = await readAnnouncements(now);
    if (!data || data.list.length === 0) return none();
    const { userId } = await auth();
    let audience;
    if (!userId) audience = viewerAudience(false);
    else {
      const ent = await getEntitlements(userId);
      audience = viewerAudience(true, ent.membership.state, ent.status);
    }
    if (!audience) return none();
    // Read-only: only looked up when a linked announcement could actually be shown to this viewer.
    let promo: PromoView = { active: false, endsAt: null };
    if (data.list.some((a) => a.linkedToAnnualPromo && a.enabled && a.audience.includes(audience))) {
      const p = await currentPromo(now);
      promo = { active: p.active, endsAt: p.endsAt };
    }
    const pick = selectAnnouncement(data.list, audience, now, promo);
    return NextResponse.json({ announcement: pick ? toPublic(pick) : null }, { headers: NO_STORE });
  } catch (err) {
    console.error("announcements/active failed", err);
    return none();
  }
}
