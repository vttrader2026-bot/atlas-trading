"use client";

// The chart objects behind the SMA overlay, the RSI and MACD panels and the two analysis overlays (swing labels, auto
// support/resistance lines). Everything is derived from the candles already on the chart: no extra requests, and
// toggling never refetches. Lower panels (volume, RSI, MACD) are rebuilt together in a fixed order, so toggling one can
// never put another into the wrong panel.

import type { ISeriesApi, SeriesMarker, Time } from "lightweight-charts";
import { EXTRA_COLORS, RSI_PERIOD, SMA_PERIOD } from "@/lib/chartIndicators";
import { levelLines, structureMarks } from "@/lib/chartOverlays";
import { chartExtras } from "@/lib/chartExtras";
import { paneStretch } from "@/lib/chartLayout";
import { candleColors, withAlpha } from "@/lib/chartSettings";
import { calcMACD, calcRSI, calcSMA } from "@/lib/indicators";
import type { Candle } from "@/lib/marketDataTypes";
import { themeColors, toTime, type ChartCore } from "@/components/charts/hooks/chartCore";

const pt = (p: { time: number; value: number }) => ({ time: toTime(p.time), value: p.value });

/** Adds or removes the lower panels (volume, RSI, MACD) so they match the settings, then repaints them. Cheap when nothing changed. */
export function layoutSubPanes(core: ChartCore): void {
  const chart = core.chartRef.current;
  const lwc = core.lwcRef.current;
  if (!chart || !lwc) return;
  const s = core.settingsRef.current;
  const ind = core.indicatorsRef.current;
  const key = [s.volume && "volume", ind.rsi && "rsi", ind.macd && "macd"].filter(Boolean).join(",");
  if (key === core.panesKeyRef.current) return;

  if (core.volumeSeriesRef.current) chart.removeSeries(core.volumeSeriesRef.current);
  core.volumeSeriesRef.set(null);
  if (core.rsiSeriesRef.current) chart.removeSeries(core.rsiSeriesRef.current);
  core.rsiSeriesRef.set(null);
  const m = core.macdSeriesRef.current;
  if (m) {
    chart.removeSeries(m.hist);
    chart.removeSeries(m.line);
    chart.removeSeries(m.signal);
  }
  core.macdSeriesRef.set(null);
  while (chart.panes().length > 1) chart.removePane(chart.panes().length - 1);

  const theme = themeColors();
  if (s.volume) {
    core.volumeSeriesRef.set(chart.addSeries(lwc.HistogramSeries, { priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false }, chart.panes().length));
  }
  if (ind.rsi) {
    const rsi = chart.addSeries(
      lwc.LineSeries,
      { color: EXTRA_COLORS.rsi, lineWidth: 1, priceLineVisible: false, lastValueVisible: true, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) },
      chart.panes().length
    );
    for (const price of [30, 70]) rsi.createPriceLine({ price, color: withAlpha(theme.text, "88"), lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: "" });
    core.rsiSeriesRef.set(rsi);
  }
  if (ind.macd) {
    const pane = chart.panes().length;
    const hist = chart.addSeries(lwc.HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
    const line = chart.addSeries(lwc.LineSeries, { color: EXTRA_COLORS.macd, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, pane);
    const signal = chart.addSeries(lwc.LineSeries, { color: EXTRA_COLORS.signal, lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, pane);
    core.macdSeriesRef.set({ hist, line, signal });
  }
  core.panesKeyRef.set(key);

  applyPaneStretch(core);
  paintSubPanes(core, core.candlesRef.current);
}

/** Panel proportions; phones (under 640px) give the price pane more room when two or more lower panels are on. */
export function applyPaneStretch(core: ChartCore): void {
  const chart = core.chartRef.current;
  if (!chart) return;
  const panes = chart.panes();
  const compact = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
  const factors = paneStretch(panes.length - 1, compact);
  panes.forEach((p, i) => p.setStretchFactor(factors[i] ?? 1));
}

/** Volume, RSI and MACD data for the whole history (initial load, resync, or after the panels were rebuilt). */
export function paintSubPanes(core: ChartCore, candles: Candle[]): void {
  const theme = themeColors();
  const colors = candleColors(core.settingsRef.current, theme);
  core.volumeSeriesRef.current?.setData(candles.map((c) => ({ time: toTime(c.openTime), value: c.volume, color: withAlpha(c.close >= c.open ? colors.up : colors.down) })));
  core.rsiSeriesRef.current?.setData(calcRSI(candles, RSI_PERIOD).map(pt));
  const m = core.macdSeriesRef.current;
  if (m) {
    const r = calcMACD(candles);
    m.line.setData(r.macd.map(pt));
    m.signal.setData(r.signal.map(pt));
    m.hist.setData(r.histogram.map((p) => ({ time: toTime(p.time), value: p.value, color: withAlpha(p.value >= 0 ? theme.bull : theme.bear, "99") })));
  }
}

/** SMA line, lower panels and overlays for the whole history. */
export function paintExtras(core: ChartCore, candles: Candle[]): void {
  core.smaSeriesRef.current?.setData(calcSMA(candles, SMA_PERIOD).map(pt));
  paintSubPanes(core, candles);
  paintOverlays(core, candles);
}

/** Live tick: only the newest point of each moving series is recomputed. Throws if the chart rejects a point (callers resync). */
export function updateExtrasLive(core: ChartCore, candles: Candle[]): void {
  const last = (a: { time: number; value: number }[]) => a[a.length - 1];
  const t = toTime(candles[candles.length - 1].openTime);
  const sma = core.smaSeriesRef.current;
  if (sma) {
    const p = last(calcSMA(candles, SMA_PERIOD));
    if (p && toTime(p.time) === t) sma.update(pt(p));
  }
  const rsi = core.rsiSeriesRef.current;
  if (rsi) {
    const p = last(calcRSI(candles, RSI_PERIOD));
    if (p && toTime(p.time) === t) rsi.update(pt(p));
  }
  const m = core.macdSeriesRef.current;
  if (m) {
    const r = calcMACD(candles);
    const theme = themeColors();
    const a = last(r.macd), b = last(r.signal), h = last(r.histogram);
    if (a && toTime(a.time) === t) m.line.update(pt(a));
    if (b && toTime(b.time) === t) m.signal.update(pt(b));
    if (h && toTime(h.time) === t) m.hist.update({ time: t, value: h.value, color: withAlpha(h.value >= 0 ? theme.bull : theme.bear, "99") });
  }
}

/** Swing labels and support/resistance lines. Recomputed on load, resync and each new candle (swings only confirm then). */
export function paintOverlays(core: ChartCore, candles: Candle[]): void {
  const candleSeries = core.candleSeriesRef.current as ISeriesApi<"Candlestick"> | null;
  const lwc = core.lwcRef.current;
  if (!candleSeries || !lwc) return;
  const ind = core.indicatorsRef.current;
  const theme = themeColors();

  if (!core.markersRef.current) core.markersRef.set(lwc.createSeriesMarkers(candleSeries, []));
  const marks: SeriesMarker<Time>[] = ind.structure
    ? structureMarks(candles).map((m) => {
        const high = m.label === "HH" || m.label === "LH";
        const bullish = m.label === "HH" || m.label === "HL";
        return { time: toTime(m.time), position: high ? "aboveBar" : "belowBar", shape: "circle", size: 0.5, color: bullish ? theme.bull : theme.bear, text: m.label };
      })
    : [];
  core.markersRef.current?.setMarkers(marks);

  for (const l of core.levelLinesRef.current) candleSeries.removePriceLine(l);
  core.levelLinesRef.set([]);
  if (ind.zones) {
    const ex = chartExtras(document.documentElement.lang === "ar" ? "ar" : document.documentElement.lang === "fr" ? "fr" : "en");
    core.levelLinesRef.set(
      levelLines(candles).map((l) =>
        candleSeries.createPriceLine({
          price: l.price,
          color: l.side === "support" ? theme.bull : theme.bear,
          lineWidth: 1,
          lineStyle: 2,
          axisLabelVisible: true,
          title: `${l.side === "support" ? ex.levelSupport : ex.levelResistance}×${l.touches}`,
        })
      )
    );
  }
}

/** Applies visibility/theme to the SMA line and resyncs the overlays and lower panels with the toggles. */
export function syncIndicatorState(core: ChartCore): void {
  const ind = core.indicatorsRef.current;
  core.smaSeriesRef.current?.applyOptions({ visible: ind.sma });
  layoutSubPanes(core);
  paintOverlays(core, core.candlesRef.current);
}

export function clearExtras(core: ChartCore): void {
  core.smaSeriesRef.current?.setData([]);
  core.rsiSeriesRef.current?.setData([]);
  const m = core.macdSeriesRef.current;
  m?.line.setData([]);
  m?.signal.setData([]);
  m?.hist.setData([]);
  core.markersRef.current?.setMarkers([]);
  const cs = core.candleSeriesRef.current;
  if (cs) for (const l of core.levelLinesRef.current) cs.removePriceLine(l);
  core.levelLinesRef.set([]);
}
