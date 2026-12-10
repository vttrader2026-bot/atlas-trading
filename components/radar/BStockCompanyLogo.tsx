"use client";

import { useState } from "react";

type Props = {
  ticker: string | null;
  code: string;
  size?: "sm" | "md";
};

export function BStockCompanyLogo({ ticker, code, size = "md" }: Props) {
  const [failed, setFailed] = useState(false);
  const normalized = typeof ticker === "string" ? ticker.trim().toUpperCase() : "";
  const valid = /^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(normalized);
  const dimensions = size === "sm" ? "h-8 w-8" : "h-10 w-10";

  if (!valid || failed) {
    return (
      <span
        aria-hidden="true"
        className={`flex ${dimensions} shrink-0 items-center justify-center rounded-full border border-line bg-surface-raised font-data text-xs font-bold text-text-muted`}
      >
        {code.slice(0, 3)}
      </span>
    );
  }

  return (
    <span className={`flex ${dimensions} shrink-0 items-center justify-center overflow-hidden rounded-full border border-line bg-white`}>
      <img
        src={`https://logoapi.sh/ticker/${encodeURIComponent(normalized)}.svg?fallback=none`}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className="h-full w-full object-contain p-1"
        onError={() => setFailed(true)}
      />
    </span>
  );
}