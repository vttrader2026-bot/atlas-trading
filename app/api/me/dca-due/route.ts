// DCA-DUE-v1: the bell's DCA reminder. GET = the scheduled DCA purchases that are due (UTC) and not yet recorded: { count, due: [{ planId, slot, planName, asset, date, amount }] }. It is derived from
// the member's own Investor plans and purchases on every request, so a reminder stays until the purchase is recorded and can never
// be duplicated. Read-only: nothing is stored, no purchase is recorded, no plan is changed, no push is sent.
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/userStore";
import { investorKey } from "@/lib/investor/atomic";
import { parseDoc } from "@/lib/investor/model";
import { dueDcaDetails, utcToday } from "@/lib/investor/dcaDue";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" } as const;

export async function GET() {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  try {
    const stored = await ctx.redis.get<unknown>(investorKey(ctx.userId));
    const parsed = stored ? parseDoc(stored) : null;
    const due = parsed && parsed.ok ? dueDcaDetails(parsed.doc, utcToday()) : [];
    return NextResponse.json({ count: due.length, due }, { headers });
  } catch (err) {
    console.error("me/dca-due failed", err);
    return NextResponse.json({ count: 0, due: [] }, { headers }); // the indicator just stays off
  }
}
