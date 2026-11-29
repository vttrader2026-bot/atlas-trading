"use client";

// Indicator toggles and their effect on the chart. Visibility only: toggling
// never refetches: panels and overlays are rebuilt from the candles already on the chart.

import { useCallback, useEffect, useState } from "react";
import { DEFAULT_INDICATORS, EMA_DEFS, canToggle, type IndicatorId } from "@/lib/chartIndicators";
import type { ChartCore } from "@/components/charts/hooks/chartCore";
import { applyPaneStretch, syncIndicatorState } from "@/components/charts/hooks/indicatorSeries";

export function useChartIndicators(core: ChartCore, chartReady: boolean) {
  const [indicators, setIndicators] = useState<Record<IndicatorId, boolean>>(DEFAULT_INDICATORS);

  useEffect(() => {
    core.indicatorsRef.set(indicators);
    for (const e of EMA_DEFS) core.emaSeriesRef.current[e.period]?.applyOptions({ visible: indicators[e.id] });
    if (chartReady) syncIndicatorState(core); // SMA visibility, RSI/MACD panels, swing labels and S/R lines
  }, [core, indicators, chartReady]);

  // Re-proportion the panels when the phone/desktop breakpoint is crossed (rotation, window resize).
  useEffect(() => {
    if (!chartReady) return;
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => applyPaneStretch(core);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [core, chartReady]);

  const toggle = useCallback((id: IndicatorId) => {
    if (!canToggle(id)) return;
    setIndicators((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  return { indicators, toggle };
}
