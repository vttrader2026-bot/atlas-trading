"use client";

import { useEffect, useMemo, useState } from "react";
import { Ticker24h } from "@/lib/binance";
import { subscribe, getCachedTickers, getStreamStatus, getTickerMeta, subscribeStatus, type StreamStatus, type TickerMeta } from "@/lib/binanceStream";

/**
 * Live-updating map of USDT ticker data (symbol -> Ticker24h), fed by
 * Binance's public WebSocket stream instead of REST polling. All components
 * using this hook share one underlying connection (see lib/binanceStream).
 */
export function useLiveTickers(): Record<string, Ticker24h> {
  const [tickers, setTickers] = useState<Record<string, Ticker24h>>(getCachedTickers);

  useEffect(() => {
    return subscribe((next) => setTickers({ ...next }));
  }, []);

  return tickers;
}

/**
 * BSTOCKS-FRESHNESS-v1: health of the same shared socket (never a second connection), refreshed every second so "no messages for N
 * seconds" is noticed even while the socket still looks open. `now` is 0 until the first tick, so nothing is rendered from a stale clock.
 */
export function useLiveStatus(): { status: StreamStatus; now: number } {
  const [snap, setSnap] = useState<{ status: StreamStatus; now: number }>(() => ({ status: getStreamStatus(), now: 0 }));
  useEffect(() => {
    const tick = () => setSnap({ status: getStreamStatus(), now: Date.now() });
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    const off = subscribeStatus(tick);
    return () => { clearTimeout(first); clearInterval(id); off(); };
  }, []);
  return snap;
}

/** 24h trade counts (see getTickerMeta). Re-read whenever `tickers` changes. */
export function useTickerMeta(tickers: unknown): Readonly<Record<string, TickerMeta>> {
  return useMemo(() => ({ ...getTickerMeta() }), [tickers]); // eslint-disable-line react-hooks/exhaustive-deps -- the live tickers object changing is the signal
}
