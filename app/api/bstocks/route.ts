// BSTOCKS-v1: GET /api/bstocks = the official Binance bStocks list { status, stale, updatedAt, assets: [{ code, name, underlying }] }.
// All logic (API key, one-hour cache, last-good fallback) lives in lib/bstocksServer.ts; the key is never part of any response.
import { NextResponse } from "next/server";
import { loadBStocks } from "@/lib/bstocksServer";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET() {
  const r = await loadBStocks();
  return NextResponse.json(r, { status: r.status === "unavailable" ? 503 : 200, headers: { "Cache-Control": "no-store" } });
}
