// NOTIFY-CENTER-v2: GET = everything the header bell shows, in ONE request for the signed-in member:
//  { videos: { count, latestId }, dca: { count }, unread }. Read-only (see lib/bellData.ts). Signed-out callers get 401.
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/userStore";
import { getBellSummary } from "@/lib/bellData";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" } as const;

export async function GET() {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  return NextResponse.json(await getBellSummary(ctx.redis, ctx.userId), { headers });
}
