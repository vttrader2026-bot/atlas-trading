"use client";

import { getAllTickers24h, Ticker24h } from "@/lib/binance";

// Shared, singleton WebSocket connection to Binance's public combined ticker
// stream. Replaces REST polling: Binance pushes a full array of 24h stats for
// every symbol roughly once a second, so every subscriber (TickerStrip,
// Radar, ...) reads from one connection instead of each polling REST on its
// own timer. No API key required - this is a public market-data stream.

type Listener = (tickers: Record<string, Ticker24h>) => void;

type RawTicker = {
  s: string; // symbol
  c: string; // last price
  P: string; // price change percent
  h: string; // high price
  l: string; // low price
  q: string; // quote volume
  n?: number; // number of trades in the 24h window (kept in a side map, see getTickerMeta)
};

// BSTOCKS-FRESHNESS-v1: read-only health of this one shared socket, for status displays. Nothing here opens another connection,
// changes what the cache holds, or changes what subscribers receive.
export type SocketState = "idle" | "connecting" | "open" | "closed";
export type StreamStatus = {
  socket: SocketState;
  /** Failed connection attempts since the last real ticker frame. */
  attempt: number;
  /** When the current socket opened (ms), or 0 if it is not open. Open without a later lastMessageAt = connected but silent. */
  openedAt: number;
  /** When the last WebSocket frame arrived (ms), or 0. */
  lastMessageAt: number;
  /** When the REST bootstrap last landed (ms), or 0. */
  lastRestAt: number;
  everOpened: boolean;
};
/** 24h statistics that Ticker24h does not carry. Only symbols Binance reported a trade count for appear here. */
export type TickerMeta = { trades: number };

// Binance retired the old 24hr array stream (its socket still opens but sends no frames). "!ticker_1d@arr" carries the same 24h-style fields
// (s, c, P, h, l, q, n) once a second, changed symbols only. 443 is Binance's documented fallback port.
export const WS_STREAM = "!ticker_1d@arr";
export const WS_HOSTS = ["wss://stream.binance.com:9443", "wss://stream.binance.com:443"];
const WS_PATH = `/ws/${WS_STREAM}`;
const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30000;
/** A socket that has not opened by then is abandoned. */
export const CONNECT_TIMEOUT_MS = 15000;
/** An open socket that delivers no ticker frame for this long is treated as dead and replaced. */
export const SILENCE_MS = 20000;

let ws: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let watchdogTimer: ReturnType<typeof setTimeout> | null = null;
let hostIndex = 0;
let openedAt = 0;
let attempt = 0;
let bootstrapped = false;
let cache: Record<string, Ticker24h> = {};
const listeners = new Set<Listener>();
let socketState: SocketState = "idle";
let lastMessageAt = 0;
let lastRestAt = 0;
let everOpened = false;
const meta: Record<string, TickerMeta> = {};
const statusListeners = new Set<() => void>();

function notifyStatus() {
  for (const l of statusListeners) l();
}

function notify() {
  for (const l of listeners) l(cache);
}

function mergeRest(all: Ticker24h[]) {
  // Only fill in symbols the WebSocket hasn't already updated, so a slower
  // REST response never overwrites fresher live data.
  for (const t of all) {
    if (!cache[t.symbol]) cache[t.symbol] = t;
    // Binance's REST 24h ticker also carries "count" (24h trades). Keep it beside the ticker, unless the live stream already gave one.
    const count = Number((t as unknown as { count?: unknown }).count);
    if (!meta[t.symbol] && Number.isFinite(count) && count >= 0) meta[t.symbol] = { trades: count };
  }
  lastRestAt = Date.now();
  notify();
  notifyStatus();
}

async function bootstrap() {
  if (bootstrapped) return;
  bootstrapped = true;
  try {
    const all = await getAllTickers24h();
    mergeRest(all);
  } catch {
    bootstrapped = false; // allow a retry on the next subscribe
  }
}

function clearWatchdog() {
  if (watchdogTimer) {
    clearTimeout(watchdogTimer);
    watchdogTimer = null;
  }
}

function clearReconnect() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

/** Detach every handler first so a dying socket can never touch the cache or schedule anything. */
function dropSocket(sock: WebSocket | null) {
  if (!sock) return;
  sock.onopen = null;
  sock.onmessage = null;
  sock.onerror = null;
  sock.onclose = null;
  try {
    sock.close();
  } catch {
    // already closed
  }
}

function armWatchdog(ms: number, sock: WebSocket) {
  clearWatchdog();
  watchdogTimer = setTimeout(() => {
    if (ws !== sock) return;
    // Connecting for too long, or open but silent: replace the socket, on the other port.
    handleDown(sock);
  }, ms);
}

function handleDown(sock: WebSocket) {
  if (ws !== sock) return; // stale socket
  clearWatchdog();
  dropSocket(sock);
  ws = null;
  openedAt = 0;
  socketState = listeners.size === 0 ? "idle" : "closed";
  notifyStatus();
  if (listeners.size === 0) return; // nobody's listening, don't reconnect
  const delay = Math.min(RECONNECT_BASE_MS * 2 ** attempt, RECONNECT_MAX_MS);
  attempt += 1;
  hostIndex = (hostIndex + 1) % WS_HOSTS.length;
  clearReconnect();
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, delay);
}

/** Returns true when the frame was a real ticker array (even if it held no USDT symbol we keep). */
function applyFrame(data: unknown): boolean {
  let raw: unknown;
  try {
    raw = JSON.parse(String(data));
  } catch {
    return false; // malformed frame, the next one arrives within a second
  }
  if (!Array.isArray(raw)) return false;
  let valid = false;
  let changed = false;
  for (const t of raw as Partial<RawTicker>[]) {
    if (!t || typeof t.s !== "string" || typeof t.c !== "string") continue;
    valid = true;
    if (!t.s.endsWith("USDT")) continue;
    if (typeof t.P !== "string" || typeof t.h !== "string" || typeof t.l !== "string" || typeof t.q !== "string") continue;
    if (typeof t.n === "number" && Number.isFinite(t.n)) meta[t.s] = { trades: t.n };
    cache[t.s] = {
      symbol: t.s,
      lastPrice: t.c,
      priceChangePercent: t.P,
      highPrice: t.h,
      lowPrice: t.l,
      quoteVolume: t.q,
    };
    changed = true;
  }
  if (valid) {
    lastMessageAt = Date.now();
    attempt = 0;
  }
  if (changed) notify();
  return valid;
}

function connect() {
  if (typeof window === "undefined" || ws || listeners.size === 0) return;
  clearReconnect();
  const sock = new WebSocket(WS_HOSTS[hostIndex % WS_HOSTS.length] + WS_PATH);
  ws = sock;
  socketState = "connecting";
  notifyStatus();
  armWatchdog(CONNECT_TIMEOUT_MS, sock);
  let gotFrame = false;

  sock.onopen = () => {
    if (ws !== sock) return;
    socketState = "open";
    everOpened = true;
    openedAt = Date.now();
    armWatchdog(SILENCE_MS, sock);
    notifyStatus();
  };

  sock.onmessage = (event) => {
    if (ws !== sock) return; // stale socket: never overwrite fresher data
    if (applyFrame(event.data)) {
      armWatchdog(SILENCE_MS, sock);
      if (!gotFrame) {
        gotFrame = true;
        notifyStatus(); // first real data on this socket: status may now say Live
      }
    }
  };

  sock.onclose = () => handleDown(sock);
  sock.onerror = () => handleDown(sock);
}

/** Subscribe to live ticker updates. Returns an unsubscribe function. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  if (Object.keys(cache).length > 0) listener(cache);
  bootstrap();
  connect();

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearReconnect();
      clearWatchdog();
      const sock = ws;
      ws = null;
      dropSocket(sock);
      attempt = 0;
      hostIndex = 0;
      openedAt = 0;
      socketState = "idle";
      notifyStatus();
    }
  };
}

export function getCachedTickers(): Record<string, Ticker24h> {
  return cache;
}

/** Health of the shared socket right now (a fresh object each call). */
export function getStreamStatus(): StreamStatus {
  return { socket: socketState, attempt, openedAt, lastMessageAt, lastRestAt, everOpened };
}

/** Called when the socket opens, closes, reconnects, or the REST bootstrap lands. Not called per message. */
export function subscribeStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => void statusListeners.delete(listener);
}

/** 24h trade counts by symbol (live stream first, REST bootstrap otherwise). Missing = unknown, never zero. */
export function getTickerMeta(): Readonly<Record<string, TickerMeta>> {
  return meta;
}
