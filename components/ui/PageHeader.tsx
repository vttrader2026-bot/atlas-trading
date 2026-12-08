import type { ReactNode } from "react";

/**
 * HEADERS-v1: the one page header for ATLAS TRADING. Order is always: eyebrow, title (the page's only h1), one-sentence description,
 * metadata row (counts, status chips), note (disclaimer / limits). Actions sit at the end of the title row and drop below it on a phone.
 * Metadata, counters, badges and disclaimers go in their own slots, never inside the title or the description sentence.
 * Presentation only: no data, no state, no translation. Use logical spacing only (RTL-safe).
 */
export default function PageHeader({
  title, description, eyebrow, meta, actions, note, srOnly = false, className = "",
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  note?: ReactNode;
  /** Keeps the h1 for screen readers and search engines on pages whose workspace fills the screen (Charts). */
  srOnly?: boolean;
  className?: string;
}) {
  return (
    <div data-page-header className={`${srOnly ? "sr-only" : ""} ${className}`.trim()}>
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 max-w-2xl flex-1 basis-72">
          {eyebrow && <p className="text-label text-gold">{eyebrow}</p>}
          <h1 className={`${eyebrow ? "mt-1.5" : ""} break-words text-3xl font-bold tracking-tight sm:text-4xl`}>{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-base leading-relaxed text-text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:gap-3">{actions}</div>}
      </div>
      {meta && <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-text-muted">{meta}</div>}
      {note && <div role="note" className="mt-3 max-w-3xl border-s-2 border-gold ps-3 text-xs leading-relaxed text-text-muted sm:text-sm">{note}</div>}
    </div>
  );
}
