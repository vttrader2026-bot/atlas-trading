"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { MAX_DRAFTS, MAX_NAME, draftTitle, sortDrafts, type DraftStore, type StoredDraft } from "@/lib/tradeDrafts";
import {
  SEARCH_MIN, defaultOpen, filterDrafts, intlLocale, readPanelChoice, relativeTime, summarizeDraft, writePanelChoice,
} from "@/lib/tradeDraftSummary";
import { pct, price, usd } from "@/components/journal/format";
import { tradeDraftsEn } from "@/lib/i18n/parts/tradeDrafts.en";
import { tradeDraftsAr } from "@/lib/i18n/parts/tradeDrafts.ar";
import { tradeDraftsFr } from "@/lib/i18n/parts/tradeDrafts.fr";

type DraftKey = keyof typeof tradeDraftsEn;
const DRAFT_TEXT: Record<string, Record<DraftKey, string>> = { en: tradeDraftsEn, ar: tradeDraftsAr, fr: tradeDraftsFr };

export type DraftsError = "save" | "read" | "limit" | null;

const ACTION_BTN =
  "inline-flex min-h-10 items-center justify-center rounded-md px-3 text-sm lg:min-h-8 lg:px-2.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold";

/** The three-dot menu (Rename / Delete). The popup is position:fixed so the scrolling list never clips it. */
function RowMenu({
  open, onToggle, onClose, onRename, onDelete, triggerRef, label, renameLabel, deleteLabel,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: (restoreFocus: boolean) => void;
  onRename: () => void;
  onDelete: () => void;
  triggerRef: (el: HTMLButtonElement | null) => void;
  label: string;
  renameLabel: string;
  deleteLabel: string;
}) {
  const btn = useRef<HTMLButtonElement | null>(null);
  const menu = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<React.CSSProperties>({});

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const rtl = getComputedStyle(document.documentElement).direction === "rtl";
    const flipUp = r.bottom + 96 > window.innerHeight && r.top > 96;
    setPos({
      position: "fixed",
      ...(flipUp ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      ...(rtl ? { left: Math.max(8, r.left) } : { right: Math.max(8, window.innerWidth - r.right) }),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (e: MouseEvent) => {
      const n = e.target as Node;
      if (!menu.current?.contains(n) && !btn.current?.contains(n)) onClose(false);
    };
    const close = () => onClose(false);
    document.addEventListener("mousedown", away);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", away);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open, onClose]);

  const move = (e: React.KeyboardEvent) => {
    const items = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") { e.preventDefault(); onClose(true); }
    else if (e.key === "Tab") onClose(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); items[items.length - 1]?.focus(); }
  };

  const item = "block w-full px-4 py-2.5 text-start text-sm hover:bg-surface focus-visible:bg-surface focus-visible:outline-none";
  return (
    <>
      <button
        type="button"
        ref={(el) => { btn.current = el; triggerRef(el); }}
        className={`${ACTION_BTN} min-w-10 text-text-muted hover:text-text`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); onToggle(); } }}
      >
        <span aria-hidden="true" className="text-lg leading-none">⋯</span>
      </button>
      {open && (
        <div ref={menu} role="menu" aria-label={label} style={pos} onKeyDown={move}
          className="z-30 min-w-40 overflow-hidden rounded-lg border border-line bg-surface-raised shadow-lg">
          <button type="button" role="menuitem" className={item} onClick={onRename}>{renameLabel}</button>
          <button type="button" role="menuitem" className={`${item} text-bear`} onClick={onDelete}>{deleteLabel}</button>
        </div>
      )}
    </>
  );
}

/** "My drafts": collapsible list of saved Trade Plan drafts with compact rows, plus loading, empty and error states. */
export default function DraftsPanel({
  store, loading, error, onNew, onOpen, onRename, onDelete, onDismissError,
}: {
  store: DraftStore | null;
  loading: boolean;
  error: DraftsError;
  onNew: () => void;
  onOpen: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onDismissError: () => void;
}) {
  const { t, lang } = useLanguage();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  // Read once on the client. Nothing is rendered from it until drafts have loaded, so server and client markup match.
  const [choice, setChoice] = useState<boolean | null>(() => readPanelChoice());
  const [now, setNow] = useState(() => Date.now());
  const triggers = useRef(new Map<string, HTMLButtonElement | null>());
  const newBtn = useRef<HTMLButtonElement | null>(null);
  const drafts = store ? sortDrafts(store.drafts) : [];

  // Keep "2h ago" fresh while the page stays open.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const count = drafts.length;
  const open = choice ?? defaultOpen(count);
  const showSearch = count >= SEARCH_MIN;
  const visible = showSearch ? filterDrafts(drafts, query) : drafts;
  const current = store?.activeId ? drafts.find((d) => d.id === store.activeId) : undefined;
  const currentTitle = current ? draftTitle(current) || t("tradePlan.drafts.untitled") : null;
  const locale = intlLocale(lang);
  // The compact-list labels come from lib/i18n/parts/tradeDrafts.*; a tradePlan.drafts.<key> entry in the main dictionary wins if one is ever added.
  const tx = (k: DraftKey) => {
    const path = `tradePlan.drafts.${k}`;
    const v = t(path);
    return v !== path ? v : (DRAFT_TEXT[lang] ?? tradeDraftsEn)[k];
  };

  const toggle = () => { const next = !open; setChoice(next); writePanelChoice(next); };
  const focusTrigger = (id: string) => requestAnimationFrame(() => triggers.current.get(id)?.focus());

  const errText =
    error === "save" ? t("tradePlan.drafts.errSave")
    : error === "read" ? t("tradePlan.drafts.errRead")
    : error === "limit" ? t("tradePlan.drafts.errLimit").replace("{n}", String(MAX_DRAFTS))
    : null;

  const row = (d: StoredDraft) => {
    const active = d.id === store?.activeId;
    const pair = d.plan.pair.trim().toUpperCase();
    const title = draftTitle(d) || t("tradePlan.drafts.untitled");
    const s = summarizeDraft(d);
    const dash = "—";
    return (
      <li
        key={d.id}
        aria-current={active || undefined}
        className={`border-s-2 ps-3 py-2 text-sm ${active ? "border-gold bg-gold/5" : "border-transparent"}`}
      >
        {editing === d.id ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              onRename(d.id, name);
              setEditing(null);
              focusTrigger(d.id);
            }}
          >
            <input
              autoFocus
              className="input min-w-0 flex-1"
              maxLength={MAX_NAME}
              value={name}
              placeholder={t("tradePlan.drafts.namePlaceholder")}
              aria-label={t("tradePlan.drafts.rename")}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") { setEditing(null); focusTrigger(d.id); } }}
            />
            <button type="submit" className="btn-primary">{t("tradePlan.drafts.saveName")}</button>
            <button type="button" className="btn-secondary" onClick={() => { setEditing(null); focusTrigger(d.id); }}>{t("tradePlan.drafts.cancel")}</button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 md:flex-nowrap">
            <div className="order-1 flex min-w-0 flex-1 items-baseline gap-2 md:w-44 md:flex-none">
              <span className="truncate font-medium" dir="auto" title={title}>{title}</span>
              {d.name && pair && <span className="hidden shrink-0 text-xs text-text-muted md:inline" dir="ltr">{pair}</span>}
            </div>
            <div className="order-5 flex basis-full flex-wrap items-center gap-x-3 gap-y-0.5 text-xs md:order-3 md:min-w-0 md:flex-1 md:basis-auto">
              <span className={`tag shrink-0 md:min-w-[4.25rem] md:justify-center ${s.direction === "Long" ? "tag-bull" : ""}`}>
                {s.direction === "Long" ? t("risk.long") : t("tradePlan.wait")}
              </span>
              {d.name && pair && <span className="text-text-muted md:hidden" dir="ltr">{pair}</span>}
              <span><span className="text-text-muted">{tx("entry")} </span><span className="font-data" dir="ltr">{s.entry === null ? dash : price(s.entry)}</span></span>
              <span><span className="text-text-muted">{tx("stop")} </span><span className="font-data" dir="ltr">{s.stop === null ? dash : price(s.stop)}</span></span>
              <span>
                <span className="text-text-muted">{tx("risk")} </span>
                <span className="font-data" dir="ltr">{s.riskPct === null || s.riskUsd === null ? dash : `${pct(s.riskPct)} · ${usd(s.riskUsd)}`}</span>
              </span>
              {d.plan.status === "entered" && <span className="tag">{t("tradePlan.enteredChip")}</span>}
              <time className="text-text-muted md:ms-auto" dateTime={new Date(d.updatedAt).toISOString()} title={new Date(d.updatedAt).toLocaleString()}>
                {relativeTime(d.updatedAt, now, locale)}
              </time>
            </div>
            <div className="order-3 flex shrink-0 items-center gap-1 md:order-4">
              {active ? (
                <span className="tag tag-bull">{t("tradePlan.drafts.current")}</span>
              ) : (
                <button type="button" className={`${ACTION_BTN} border border-line text-gold hover:border-gold`} onClick={() => onOpen(d.id)}>{t("tradePlan.drafts.open")}</button>
              )}
              <RowMenu
                open={menuFor === d.id}
                onToggle={() => setMenuFor(menuFor === d.id ? null : d.id)}
                onClose={(restore) => { setMenuFor(null); if (restore) focusTrigger(d.id); }}
                triggerRef={(el) => { if (el) triggers.current.set(d.id, el); else triggers.current.delete(d.id); }}
                label={`${tx("more")}: ${title}`}
                renameLabel={t("tradePlan.drafts.rename")}
                deleteLabel={t("tradePlan.drafts.delete")}
                onRename={() => { setMenuFor(null); setName(d.name); setEditing(d.id); }}
                onDelete={() => {
                  setMenuFor(null);
                  if (window.confirm(t("tradePlan.drafts.confirmDelete"))) {
                    onDelete(d.id);
                    requestAnimationFrame(() => newBtn.current?.focus());
                  } else focusTrigger(d.id);
                }}
              />
            </div>
          </div>
        )}
      </li>
    );
  };

  return (
    <section className="mt-6 card p-4 sm:p-5" aria-label={t("tradePlan.drafts.title")} aria-busy={loading}>
      <div className="flex items-center gap-3">
        <h2 className="min-w-0 flex-1 text-label text-text-muted">
          {!loading && count > 0 ? (
            <button
              type="button"
              className="flex min-h-10 w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-0 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
              aria-expanded={open}
              aria-controls="trade-plan-drafts-list"
              onClick={toggle}
            >
              <span className="flex shrink-0 items-center gap-2">
                <svg aria-hidden="true" viewBox="0 0 12 12" className={`h-3 w-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 4l4 4 4-4" /></svg>
                <span className="shrink-0 whitespace-nowrap">{t("tradePlan.drafts.title")}</span>
                <span className="tag shrink-0" dir="ltr">{count}</span>
              </span>
              {currentTitle && (
                <span className="min-w-0 flex-1 truncate text-xs normal-case tracking-normal text-text max-sm:basis-full max-sm:ps-5">
                  <span className="text-text-muted max-sm:sr-only">{tx("currentLabel")} </span>
                  <span dir="auto">{currentTitle}</span>
                </span>
              )}
            </button>
          ) : (
            t("tradePlan.drafts.title")
          )}
        </h2>
        <button type="button" ref={newBtn} className="btn-secondary shrink-0 whitespace-nowrap" onClick={onNew} disabled={loading}>{t("tradePlan.drafts.new")}</button>
      </div>

      {errText && (
        <div role="alert" className="mt-3 flex items-start gap-3 rounded-lg border border-bear/40 bg-bear/10 p-3 text-sm">
          <span className="flex-1">{errText}</span>
          <button type="button" className="text-xs underline" onClick={onDismissError}>{t("tradePlan.drafts.dismiss")}</button>
        </div>
      )}

      {loading ? (
        <p className="mt-3 text-sm text-text-muted" role="status">{t("tradePlan.drafts.loading")}</p>
      ) : count === 0 ? (
        <p className="mt-3 text-sm text-text-muted">{t("tradePlan.drafts.empty")}</p>
      ) : (
        <div id="trade-plan-drafts-list" hidden={!open}>
          {showSearch && (
            <input
              type="search"
              className="input mt-3 w-full"
              value={query}
              placeholder={tx("search")}
              aria-label={tx("search")}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {visible.length === 0 ? (
            <p className="mt-3 text-sm text-text-muted" role="status">{tx("noResults")}</p>
          ) : (
            <ul className="mt-2 max-h-[60vh] divide-y divide-line overflow-y-auto md:max-h-80" onScroll={() => menuFor && setMenuFor(null)}>
              {visible.map(row)}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
