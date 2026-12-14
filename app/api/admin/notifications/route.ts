// NOTIFY-CENTER-v2: owner-only Notification Center API. Every handler starts with requireOwner (Clerk user id === OWNER_CLERK_USER_ID,
// 404 for everyone else, same-origin check on writes). Nothing the browser sends can grant access or choose recipients:
//  - audiences are evaluated on the server (in-app at read time, push by walking the subscriber set),
//  - a send needs `confirm: true` and a one-time `sendId`, so a repeated click, retry or second tab can never send twice,
//  - the audit entry is written BEFORE anything is stored or delivered; if it cannot be written, nothing is sent.
import { NextResponse } from "next/server";
import { auditLogStrict, needsConfirm, noStore, readBody, requireOwner } from "@/lib/adminAuth";
import { getRedis } from "@/lib/redis";
import { RETENTION_DAYS, isCampaignId, isSendId, usesInApp, usesPush, validateNotification } from "@/lib/notificationCenter";
import { loadCampaigns } from "@/lib/notificationInbox";
import { vapidStatus } from "@/lib/push";
import { PUSH_BUDGET_MS, createCampaign, loadResumable, pushSubscriberCount, runPush } from "@/lib/notificationCenterServer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const unavailable = () => NextResponse.json({ error: "Notification storage is unavailable." }, { status: 503, headers: noStore });
/** L11: a push campaign never starts (nothing audited, stored or processed) when Web Push is not configured. */
const pushNotConfigured = () => {
  const v = vapidStatus();
  return v.ok ? null : NextResponse.json({ error: v.reason, code: "push_not_configured" }, { status: 503, headers: noStore });
};
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: noStore });

export async function GET(req: Request) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;
  const redis = getRedis();
  if (!redis) return unavailable();
  try {
    return NextResponse.json({ campaigns: (await loadCampaigns(redis, 50)) }, { headers: noStore });
  } catch (error) {
    console.error("notifications history failed", error);
    return bad("Could not load notification history.", 500);
  }
}

export async function POST(req: Request) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;
  const body = await readBody(req);
  if (!body) return bad("Invalid request.");
  const redis = getRedis();
  if (!redis) return unavailable();

  try {
    // ---- resume a push run that did not finish within one request ----
    if (body.action === "resume") {
      const confirmError = needsConfirm(body);
      if (confirmError) return confirmError;
      if (!isCampaignId(body.campaignId)) return bad("Invalid campaign.");
      const pending = await loadResumable(redis, body.campaignId);
      if (!pending) return bad("This notification is not waiting to be continued.", 404);
      const notConfigured = pushNotConfigured();
      if (notConfigured) return notConfigured;
      if (!(await auditLogStrict(redis, owner.userId, "notification.resume", pending.id, { audience: pending.audience, channel: pending.channel }))) {
        return bad("Audit logging failed. Nothing was sent; please retry.", 503);
      }
      const run = await runPush(redis, pending, PUSH_BUDGET_MS);
      if (run.configError) return NextResponse.json({ error: run.configError, code: "push_not_configured" }, { status: 503, headers: noStore });
      if (run.busy) return bad("Another run is already sending this notification. Wait for it to finish, then check the history.", 409);
      return NextResponse.json({ ok: true, campaign: run.campaign }, { headers: noStore });
    }

    const parsed = validateNotification(body.notification);
    if (!parsed.ok) return bad(parsed.error);
    const draft = parsed.value;

    // ---- preview: nothing is stored or sent ----
    if (body.action === "preview") {
      if (usesPush(draft)) {
        const notConfigured = pushNotConfigured();
        if (notConfigured) return notConfigured;
      }
      return NextResponse.json(
        {
          inApp: usesInApp(draft),
          retentionDays: RETENTION_DAYS,
          push: usesPush(draft),
          pushSubscribers: usesPush(draft) ? await pushSubscriberCount(redis) : 0,
        },
        { headers: noStore },
      );
    }

    // ---- send ----
    const confirmError = needsConfirm(body);
    if (confirmError) return confirmError;
    if (!isSendId(body.sendId)) return bad("Missing send token. Reload the page and try again.");
    if (usesPush(draft)) {
      const notConfigured = pushNotConfigured();
      if (notConfigured) return notConfigured;
    }
    const created = await createCampaign(redis, draft, body.sendId, (id) =>
      auditLogStrict(redis, owner.userId, "notification.send", id, { audience: draft.audience, channel: draft.channel, type: draft.type }),
    );
    if (!created.ok) {
      return NextResponse.json({ error: created.error, campaignId: created.campaignId }, { status: created.status, headers: noStore });
    }
    const run = usesPush(created.campaign) ? await runPush(redis, created.campaign, PUSH_BUDGET_MS) : null;
    if (run?.configError) return NextResponse.json({ error: `${run.configError} The notification was created but no push was processed; use "Continue sending" once push is configured.`, code: "push_not_configured", campaignId: created.campaign.id }, { status: 503, headers: noStore });
    const campaign = run ? run.campaign : created.campaign;
    return NextResponse.json({ ok: true, campaign }, { headers: noStore });
  } catch (error) {
    console.error("notifications send failed", error);
    return bad("Notification delivery failed. Check the history before retrying: it may have been partly delivered.", 500);
  }
}
