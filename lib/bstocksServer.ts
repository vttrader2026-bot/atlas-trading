// BSTOCKS-v1: server-side loader for the official bStocks list (used by app/api/bstocks). BINANCE_API_KEY is read from process.env
// here only and is never returned, logged or put in an error message (the secret key is not used at all). Binance's tokenized-assets
// endpoint needs the API key header but no signature. The list is cached for about an hour; if Binance fails, the last successful
// list is kept (memory, plus Redis when configured) and returned marked stale. There is no hard-coded fallback list.
import { getRedis } from "@/lib/redis";
import { parseTokenizedAssets, TOKENIZED_ASSETS_URL, type BStockAsset } from "@/lib/bstocks";

export const BSTOCKS_FRESH_MS = 60 * 60 * 1000;
const KEEP_SEC = 7 * 24 * 60 * 60;
export const BSTOCKS_CACHE_KEY = "bstocks:assets:v1";
type Cached = { at: number; assets: BStockAsset[] };
let memory: Cached | null = null;

/** Test hook: forget the in-memory copy. */
export function __resetBStocksCache() { memory = null; }

async function fetchOfficial(apiKey: string): Promise<BStockAsset[] | null> {
  try {
    const res = await fetch(TOKENIZED_ASSETS_URL, { headers: { "X-MBX-APIKEY": apiKey }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) { console.error("bstocks: Binance responded", res.status); return null; }
    const assets = parseTokenizedAssets(await res.json());
    if (!assets) console.error("bstocks: unexpected Binance response shape");
    return assets;
  } catch (err) {
    console.error("bstocks: Binance request failed", (err as { name?: string })?.name ?? "error");
    return null;
  }
}

async function readSaved(): Promise<Cached | null> {
  if (memory) return memory;
  try {
    const saved = await getRedis()?.get<Cached>(BSTOCKS_CACHE_KEY);
    if (saved && typeof saved.at === "number" && Array.isArray(saved.assets) && saved.assets.length > 0) { memory = saved; return saved; }
  } catch { /* Redis is optional */ }
  return null;
}

export type BStocksResult =
  | { status: "ok"; stale: boolean; updatedAt: number; assets: BStockAsset[] }
  | { status: "not_configured" | "unavailable"; assets: [] };

const ok = (c: Cached, stale: boolean): BStocksResult => ({ status: "ok", stale, updatedAt: c.at, assets: c.assets });

export async function loadBStocks(): Promise<BStocksResult> {
  const apiKey = process.env.BINANCE_API_KEY?.trim();
  const saved = await readSaved();
  if (saved && Date.now() - saved.at < BSTOCKS_FRESH_MS) return ok(saved, false);
  if (!apiKey) return saved ? ok(saved, true) : { status: "not_configured", assets: [] };
  const assets = await fetchOfficial(apiKey);
  if (assets) {
    const fresh: Cached = { at: Date.now(), assets };
    memory = fresh;
    try { await getRedis()?.set(BSTOCKS_CACHE_KEY, fresh, { ex: KEEP_SEC }); } catch { /* Redis is optional */ }
    return ok(fresh, false);
  }
  return saved ? ok(saved, true) : { status: "unavailable", assets: [] };
}
