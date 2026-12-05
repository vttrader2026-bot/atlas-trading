// WELCOME-v1 / ATLAS-GUIDE-v1: the signed-in member's profile (interest, experience, or "maybe later"), so it follows them across devices.
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/userStore";
import { mergeProfile, normalizeInterest, parseProfilePatch } from "@/lib/interest";

export const dynamic = "force-dynamic";
const key = (userId: string) => `user:${userId}:interest`;
const headers = { "Cache-Control": "no-store" } as const;

export async function GET() {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  try {
    return NextResponse.json(normalizeInterest(await ctx.redis.get(key(ctx.userId))), { headers });
  } catch (err) {
    console.error("me/interest GET failed", err);
    return NextResponse.json({ error: "Could not load your preference" }, { status: 500, headers });
  }
}

export async function PUT(req: Request) {
  const ctx = await requireUser();
  if (ctx instanceof NextResponse) return ctx;
  // ATLAS-GUIDE-v1: any valid subset of { interest, experience, dismissed } is MERGED into the saved profile, so saving one field never erases another.
  const patch = parseProfilePatch(await req.json().catch(() => null));
  if (!patch) return NextResponse.json({ error: "Invalid preference" }, { status: 400, headers });
  try {
    const value = mergeProfile(await ctx.redis.get(key(ctx.userId)), patch);
    await ctx.redis.set(key(ctx.userId), value);
    return NextResponse.json(value, { headers });
  } catch (err) {
    console.error("me/interest PUT failed", err);
    return NextResponse.json({ error: "Could not save your preference" }, { status: 500, headers });
  }
}
