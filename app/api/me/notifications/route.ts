// NOTIFY-CENTER-v2: the signed-in member's own inbox. GET = the campaigns this member may see (audience decided HERE on the server from
// their real plan / profile), newest first, with read state: { items, unread }. Read-only: nothing is stored or sent.
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/userStore";
import { getInbox } from "@/lib/notificationInbox";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" } as const;

export async function GET() {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  try {
    const { items, unread, total } = await getInbox(ctx.redis, ctx.userId);
    return NextResponse.json({ items, unread, total }, { headers });
  } catch (err) {
    console.error("me/notifications failed", err);
    return NextResponse.json({ error: "Could not load your notifications." }, { status: 500, headers });
  }
}
