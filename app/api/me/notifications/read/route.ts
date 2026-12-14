// NOTIFY-CENTER-v2: POST { id } marks one notification read, POST { all: true, ids: [...] } marks exactly the listed ids (the ones on the member's screen) read, if they are in the member's currently visible inbox. Only the signed-in
// member's own read state changes. An id that is not one of the campaigns this member may see is refused (404) and stores nothing.
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/userStore";
import { INBOX_MAX, isCampaignId } from "@/lib/notificationCenter";
import { markAllRead, markRead } from "@/lib/notificationInbox";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" } as const;

/** A write whose Origin is another site is refused (same rule as the admin API). A request with no Origin header is allowed. */
function crossSite(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("host");
  try {
    return !host || new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export async function POST(req: Request) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  if (crossSite(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403, headers });
  const body = (await req.json().catch(() => null)) as { id?: unknown; all?: unknown; ids?: unknown } | null;
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400, headers });
  try {
    if (body.all === true) {
      // The exact ids on screen are required (no timestamp, no implicit "everything"): each must be a well-formed id, at most INBOX_MAX of them.
      const ids = body.ids;
      if (!Array.isArray(ids) || ids.length === 0 || ids.length > INBOX_MAX || !ids.every(isCampaignId)) {
        return NextResponse.json({ error: "Invalid request." }, { status: 400, headers });
      }
      // Each id is checked against the member's CURRENTLY visible inbox on the server; ids that are not visible are ignored.
      const marked = await markAllRead(ctx.redis, ctx.userId, [...new Set(ids as string[])]);
      return NextResponse.json({ ok: true, marked }, { headers });
    }
    if (!isCampaignId(body.id)) return NextResponse.json({ error: "Invalid notification." }, { status: 400, headers });
    if (!(await markRead(ctx.redis, ctx.userId, body.id))) return NextResponse.json({ error: "Not found" }, { status: 404, headers });
    return NextResponse.json({ ok: true }, { headers });
  } catch (err) {
    console.error("me/notifications/read failed", err);
    return NextResponse.json({ error: "Could not save." }, { status: 500, headers });
  }
}
