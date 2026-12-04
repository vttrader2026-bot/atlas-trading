// ANNOUNCE-v1: owner-only list and save for the announcement popup (requireOwner: same Clerk user id check as the rest of /api/admin).
// GET returns the saved list plus the annual offer's state (read-only, for the preview). PUT replaces the whole list after validating every field.
import { NextResponse } from "next/server";
import { auditLog, noStore, readBody, requireOwner } from "@/lib/adminAuth";
import { getRedis } from "@/lib/redis";
import { currentPromo } from "@/lib/elitePromoStore";
import { promoVars, validateList } from "@/lib/announcements";
import { readAnnouncements, writeAnnouncements } from "@/lib/announcementStore";

export const dynamic = "force-dynamic";

export async function GET() {
  const owner = await requireOwner();
  if (owner instanceof NextResponse) return owner;
  const data = await readAnnouncements();
  if (!data) return NextResponse.json({ error: "Could not load the announcements." }, { status: 500, headers: noStore });
  const promo = await currentPromo();
  return NextResponse.json({ announcements: data.list, stored: data.stored, promo: { active: promo.active, endsAt: promo.endsAt }, vars: promoVars() }, { headers: noStore });
}

export async function PUT(req: Request) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;
  const body = await readBody(req);
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: noStore });
  const v = validateList(body.announcements);
  if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400, headers: noStore });
  // Only an announcement whose content really changed gets a new updatedAt (the browser keys its "seen this session" flag on it).
  const before = await readAnnouncements();
  const prev = new Map((before?.list ?? []).map((a) => [a.id, a]));
  const now = Date.now();
  const list = v.value.map((a) => {
    const p = prev.get(a.id);
    return p && JSON.stringify({ ...p, updatedAt: 0 }) === JSON.stringify({ ...a, updatedAt: 0 }) ? { ...a, updatedAt: p.updatedAt } : { ...a, updatedAt: now };
  });
  if (!(await writeAnnouncements(list))) return NextResponse.json({ error: "Could not save. Try again." }, { status: 500, headers: noStore });
  await auditLog(getRedis(), owner.userId, "announcements.save", "announcements", { count: list.length, enabled: list.filter((a) => a.enabled).length });
  return NextResponse.json({ ok: true, announcements: list }, { headers: noStore });
}
