// ATLAS CHARTS: the indicators menu registry. Every entry here is drawn by the chart: EMA/SMA overlays, RSI and MACD in their own
// panels, and two analysis overlays (swing structure, auto support/resistance). The menu, labels and toggles read from this list.

export type IndicatorId = "ema20" | "ema50" | "ema200" | "sma" | "rsi" | "macd" | "structure" | "zones";
export type IndicatorGroup = "overlay" | "pane";

export type IndicatorDef = {
  id: IndicatorId;
  label: string;
  group: IndicatorGroup;
  /** "active": drawn today. "soon": shown disabled. */
  status: "active" | "soon";
  /** Moving-average period for the line overlays. */
  period?: number;
  /** Overlays whose label comes from lib/chartExtras (translated). */
  extra?: "structure" | "zones";
};

export const SMA_PERIOD = 100;
export const RSI_PERIOD = 14;

export const INDICATORS: IndicatorDef[] = [
  { id: "ema20", label: "EMA 20", group: "overlay", status: "active", period: 20 },
  { id: "ema50", label: "EMA 50", group: "overlay", status: "active", period: 50 },
  { id: "ema200", label: "EMA 200", group: "overlay", status: "active", period: 200 },
  { id: "sma", label: `SMA ${SMA_PERIOD}`, group: "overlay", status: "active", period: SMA_PERIOD },
  { id: "structure", label: "Swing structure", group: "overlay", status: "active", extra: "structure" },
  { id: "zones", label: "Auto S/R", group: "overlay", status: "active", extra: "zones" },
  { id: "rsi", label: `RSI ${RSI_PERIOD}`, group: "pane", status: "active" },
  { id: "macd", label: "MACD 12 · 26 · 9", group: "pane", status: "active" },
];

export const DEFAULT_INDICATORS: Record<IndicatorId, boolean> = { ema20: true, ema50: true, ema200: false, sma: false, rsi: false, macd: false, structure: false, zones: false };

export const activeIndicators = () => INDICATORS.filter((i) => i.status === "active");
export const upcomingIndicators = () => INDICATORS.filter((i) => i.status === "soon");
/** Only indicators that are actually drawn can be switched on. */
export const canToggle = (id: IndicatorId) => INDICATORS.some((i) => i.id === id && i.status === "active");

/** The EMA overlays (the indicators that carry a period and are exponential averages). */
export const EMA_DEFS = INDICATORS.filter((i): i is IndicatorDef & { period: number } => i.status === "active" && i.id.startsWith("ema") && i.period !== undefined);
/** Line colors by EMA period; an empty string means "use the theme gold". */
export const EMA_COLORS: Record<number, string> = { 20: "#60a5fa", 50: "", 200: "#c084fc" };
export const EXTRA_COLORS = { sma: "#2dd4bf", rsi: "#a78bfa", macd: "#60a5fa", signal: "#f59e0b" } as const;
