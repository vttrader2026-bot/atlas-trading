import { NextRequest, NextResponse } from "next/server";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { createPaymentRequest, listPaymentRequests, type PaymentStatus } from "@/lib/paymentRequests";
import { sendPaymentProofToAdmin } from "@/lib/telegram";
import { currentPromo } from "@/lib/elitePromoStore";
import { expectedAmount, isDuration, isPayMethod, normalizeTelegram, validateContact } from "@/lib/elitePricing";
import { isUnlimitedElite, type Meta } from "@/lib/membership";

const MAX_PROOF_BYTES = 4 * 1024 * 1024; // ~4MB base64 payload ceiling, kept well under typical Redis/request limits

/**
 * POST: any signed-in user submits a payment request for ATLAS ELITE (1 month, or 1 year while the annual offer lasts).
 * Records it as "pending" and pings the admin on Telegram - it does NOT touch the user's plan.
 * Approval is a separate, manual admin action.
 *
 * ELITE-ANNUAL-v1: the amount is computed HERE from the plan and the method. Any amount sent by the browser is ignored.
 * The annual plan is refused unless the offer's start time can be read from Redis and fewer than 30 x 24 hours have
 * passed since it. Annual is also refused for members with ELITE and no end date (approval would change nothing for them).
 */
export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { plan?: string; duration?: string; method?: string; proof?: string; fullName?: string; whatsapp?: string; telegramUsername?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const { method, proof } = body;
  // ATLAS ELITE is the only plan. Older clients send no plan (= Elite) or "elite"; anything else is refused.
  if (body.plan !== undefined && body.plan !== "elite") {
    return NextResponse.json({ error: "Unknown plan" }, { status: 400 });
  }
  if (!isDuration(body.duration)) {
    return NextResponse.json({ error: "duration must be \"month\" or \"year\"", code: "duration_invalid" }, { status: 400 });
  }
  if (!isPayMethod(method)) {
    return NextResponse.json({ error: "Unknown payment method", code: "method_invalid" }, { status: 400 });
  }
  if (!proof) {
    return NextResponse.json({ error: "A payment screenshot is required", code: "proof_required" }, { status: 400 });
  }
  if (proof.length > MAX_PROOF_BYTES) {
    return NextResponse.json({ error: "Screenshot is too large. Please upload a smaller image." }, { status: 400 });
  }
  const contact = validateContact(body);
  if (!contact.ok) {
    return NextResponse.json(
      { error: contact.error === "name" ? "Please enter your full name." : "Please enter a valid WhatsApp number.", code: contact.error === "name" ? "name_invalid" : "whatsapp_invalid" },
      { status: 400 },
    );
  }

  const duration = body.duration;
  let promoStartedAt: number | undefined;
  if (duration === "year") {
    const promo = await currentPromo(Date.now());
    if (!promo.active || promo.startedAt === null) {
      return NextResponse.json({ error: "The annual offer is no longer available.", code: "promo_unavailable" }, { status: 409 });
    }
    promoStartedAt = promo.startedAt;
    let meta: Meta;
    try {
      const client = await clerkClient();
      meta = ((await client.users.getUser(userId)).privateMetadata ?? {}) as Meta;
    } catch (err) {
      // Cannot confirm the membership: refuse rather than risk taking money for nothing.
      console.error("payments: could not read the member's plan for an annual request", err);
      return NextResponse.json({ error: "Could not verify your membership. Please try again.", code: "membership_unverified" }, { status: 503 });
    }
    if (isUnlimitedElite(meta)) {
      return NextResponse.json({ error: "Your ELITE membership has no end date, so the annual plan is not needed.", code: "unlimited_member" }, { status: 409 });
    }
  }

  const amount = expectedAmount(duration, method).text;
  const telegramUsername = normalizeTelegram(body.telegramUsername);

  const request = await createPaymentRequest({
    userId,
    amount,
    method,
    proof,
    telegramUsername,
    duration,
    fullName: contact.value.fullName,
    whatsapp: contact.value.whatsapp,
    ...(duration === "year" ? { promo: true, promoStartedAt } : {}),
  });

  // Best-effort - a failed notification should never fail the submission
  // itself, since the request is already safely recorded in Redis. Sends
  // the actual screenshot straight to the admin's Telegram DM, with the
  // request details as the caption underneath it. The WhatsApp number is NOT sent here: it stays on the payment
  // record and is shown in the admin panel only.
  await sendPaymentProofToAdmin(
    proof,
    `💳 <b>New Atlas Elite payment request</b>\n` +
      `Plan: ${duration === "year" ? "1 year (365 days)" : "1 month (30 days)"}\n` +
      `Name: ${escapeHtml(contact.value.fullName)}\n` +
      `Method: ${escapeHtml(method)}\n` +
      `Amount: ${escapeHtml(amount)}\n` +
      `Telegram: ${escapeHtml(telegramUsername || "not provided")}\n` +
      `Request ID: <code>${request.id}</code>\n` +
      `Review it in the admin panel.`
  );

  return NextResponse.json({ id: request.id, status: request.status });
}

/**
 * GET: admin-only listing of payment requests, optionally filtered by
 * status (?status=pending). Authenticated via the same shared admin
 * secret pattern already used elsewhere in this app (e.g. trade-feed
 * publishing) - sent as a header, not a query param, so it doesn't end
 * up in server logs or browser history.
 */
export async function GET(req: NextRequest) {
  const secret = req.headers.get("x-admin-secret");
  if (!secret || secret !== process.env.ADMIN_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const statusParam = req.nextUrl.searchParams.get("status") as PaymentStatus | null;
  const requests = await listPaymentRequests(statusParam ?? undefined);
  return NextResponse.json({ requests });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
