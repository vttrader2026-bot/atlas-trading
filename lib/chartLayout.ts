// ATLAS CHARTS: relative heights of the chart panels. Index 0 is the price pane, the rest are the lower panels
// (volume, RSI, MACD) in order. On phones the price pane gets a larger share when two or more lower panels are on,
// so candles stay readable; desktop keeps the previous proportions.

export function paneStretch(lowerPanels: number, compact: boolean): number[] {
  const n = Math.max(0, Math.floor(lowerPanels));
  if (n === 0) return [1];
  const price = n === 1 ? 4 : compact ? 5 + n : 3; // 2 lower panels: 7 of 9 on phones (78%), 3 of 5 on desktop
  return [price, ...Array<number>(n).fill(1)];
}
