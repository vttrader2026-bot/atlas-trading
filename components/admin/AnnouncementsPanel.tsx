"use client";

// ANNOUNCE-v1: owner tool for the announcement popup. The page and every API call are gated on the server (requireOwner);
// nothing here grants access. Saving replaces the whole list; the server validates every field again.
import { useCallback, useEffect, useState } from "react";
import { adminApi } from "@/components/admin/adminApi";
import { AnnouncementCard } from "@/components/AnnouncementPopup";
import { AUDIENCES, LIMITS, MAX_ANNOUNCEMENTS, toPublic, type Announcement, type Audience, type Lang3, type L3, type TokenVars } from "@/lib/announcements";

type Promo = { active: boolean; endsAt: number | null };
type Load = { announcements: Announcement[]; stored: boolean; promo: Promo; vars: TokenVars };

const LANGS: Lang3[] = ["en", "ar", "fr"];
const AUD_LABEL: Record<Audience, string> = { visitor: "Signed-out visitors", free: "Free members", elite: "ELITE members" };
const pad = (n: number) => String(n).padStart(2, "0");
const toLocalInput = (ms: number | null) => { if (!ms) return ""; const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fromLocalInput = (s: string): number | null => { if (!s) return null; const t = new Date(s).getTime(); return Number.isFinite(t) ? t : null; };
const blank = (): Announcement => ({
  id: `announcement-${Date.now().toString(36)}`, enabled: false, audience: ["visitor", "free"], startsAt: null, endsAt: null, linkedToAnnualPromo: false,
  title: { en: "", ar: "", fr: "" }, description: { en: "", ar: "", fr: "" }, ctaLabel: { en: "", ar: "", fr: "" }, ctaHref: "/elite", imageUrl: null, updatedAt: Date.now(),
});
const setL3 = (v: L3, l: Lang3, s: string): L3 => ({ ...v, [l]: s });
const inputCls = "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm";

export function AnnouncementsPanel() {
  const [list, setList] = useState<Announcement[]>([]);
  const [meta, setMeta] = useState<{ promo: Promo; vars: TokenVars; stored: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editLang, setEditLang] = useState<Lang3>("en");
  const [pv, setPv] = useState<{ id: string; lang: Lang3 } | null>(null);

  const load = useCallback(async () => {
    const r = await adminApi<Load>("/api/admin/announcements");
    if (r.ok) { setList(r.data.announcements); setMeta({ promo: r.data.promo, vars: r.data.vars, stored: r.data.stored }); setError(null); setDirty(false); } else setError(r.error);
    setLoading(false);
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const patch = (id: string, p: Partial<Announcement>) => { setList((l) => l.map((a) => (a.id === id ? { ...a, ...p } : a))); setDirty(true); setNotice(null); };
  const toggleAud = (a: Announcement, k: Audience) => patch(a.id, { audience: AUDIENCES.filter((x) => (x === k ? !a.audience.includes(k) : a.audience.includes(x))) });
  const save = async () => {
    setSaving(true); setNotice(null);
    const r = await adminApi<{ announcements: Announcement[] }>("/api/admin/announcements", "PUT", { announcements: list });
    setSaving(false);
    if (r.ok) { setList(r.data.announcements); setDirty(false); setError(null); setNotice("Saved."); } else setError(r.error);
  };

  if (loading) return <p className="text-sm text-text-muted">Loading…</p>;
  const endsText = meta?.promo.active && meta.promo.endsAt ? new Date(meta.promo.endsAt).toLocaleString() : null;
  return (
    <section aria-label="Announcements">
      <p className="text-sm text-text-muted">
        Popup shown once per visit, 6 seconds after the first page load, never on /elite, sign-in, sign-up or /admin, and never over another dialog.
        {meta && (meta.promo.active
          ? <> The annual offer is <strong className="text-bull">active</strong> until {endsText}.</>
          : <> The annual offer is <strong className="text-bear">not active</strong>: announcements linked to it are not shown.</>)}
      </p>
      {meta && !meta.stored && <p className="mt-1 text-xs text-gold">Showing the built-in Year-End offer. It becomes your saved list when you press Save.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-bear">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-bull">{notice}</p>}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-secondary" disabled={list.length >= MAX_ANNOUNCEMENTS} onClick={() => { setList((l) => [...l, blank()]); setDirty(true); }}>Add announcement</button>
        <button type="button" className="btn-primary disabled:opacity-60" disabled={!dirty || saving} onClick={save}>{saving ? "Saving…" : "Save changes"}</button>
        <div role="group" aria-label="Editing language" className="ms-auto inline-flex gap-1 rounded-lg border border-line p-0.5">
          {LANGS.map((l) => (
            <button key={l} type="button" aria-pressed={editLang === l} onClick={() => setEditLang(l)} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${editLang === l ? "bg-gold/15 text-gold" : "text-text-muted hover:text-text"}`}>{l.toUpperCase()}</button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-text-muted">Texts can use {"{price} {original} {save} {pct}"}; they are filled from the real annual prices. Arabic and French fall back to English when empty. The first matching announcement in the list is shown.</p>

      {list.length === 0 && <p className="mt-6 text-sm text-text-muted">No announcements.</p>}
      <ul className="mt-4 space-y-4">
        {list.map((a, i) => {
          const dir = editLang === "ar" ? "rtl" : "ltr";
          return (
            <li key={a.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-sm font-medium">
                  <input type="checkbox" checked={a.enabled} onChange={(e) => patch(a.id, { enabled: e.target.checked })} /> Enabled
                </label>
                <code className="text-xs text-text-muted" dir="ltr">{a.id}</code>
                <div className="ms-auto flex gap-2">
                  <button type="button" className="btn-secondary" disabled={i === 0} onClick={() => { setList((l) => { const c = [...l]; [c[i - 1], c[i]] = [c[i], c[i - 1]]; return c; }); setDirty(true); }} aria-label="Move up">↑</button>
                  <button type="button" className="btn-secondary" disabled={i === list.length - 1} onClick={() => { setList((l) => { const c = [...l]; [c[i + 1], c[i]] = [c[i], c[i + 1]]; return c; }); setDirty(true); }} aria-label="Move down">↓</button>
                  <button type="button" className="btn-secondary" onClick={() => setPv(pv?.id === a.id ? null : { id: a.id, lang: editLang })}>{pv?.id === a.id ? "Hide preview" : "Preview"}</button>
                  <button type="button" className="btn-secondary" onClick={() => { if (window.confirm("Delete this announcement? It is removed when you press Save.")) { setList((l) => l.filter((x) => x.id !== a.id)); setDirty(true); } }}>Delete</button>
                </div>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="text-xs text-text-muted" htmlFor={`t-${a.id}`}>Title ({editLang.toUpperCase()}) max {LIMITS.title}</label>
                  <input id={`t-${a.id}`} dir={dir} className={inputCls} value={a.title[editLang]} maxLength={LIMITS.title} onChange={(e) => patch(a.id, { title: setL3(a.title, editLang, e.target.value) })} />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-text-muted" htmlFor={`d-${a.id}`}>Description ({editLang.toUpperCase()}) max {LIMITS.description}</label>
                  <textarea id={`d-${a.id}`} dir={dir} rows={3} className={inputCls} value={a.description[editLang]} maxLength={LIMITS.description} onChange={(e) => patch(a.id, { description: setL3(a.description, editLang, e.target.value) })} />
                </div>
                <div>
                  <label className="text-xs text-text-muted" htmlFor={`c-${a.id}`}>Button text ({editLang.toUpperCase()})</label>
                  <input id={`c-${a.id}`} dir={dir} className={inputCls} value={a.ctaLabel[editLang]} maxLength={LIMITS.cta} onChange={(e) => patch(a.id, { ctaLabel: setL3(a.ctaLabel, editLang, e.target.value) })} />
                </div>
                <div>
                  <label className="text-xs text-text-muted" htmlFor={`h-${a.id}`}>Button link (path or https://)</label>
                  <input id={`h-${a.id}`} dir="ltr" className={inputCls} value={a.ctaHref} maxLength={LIMITS.href} onChange={(e) => patch(a.id, { ctaHref: e.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-text-muted" htmlFor={`i-${a.id}`}>Image (optional, https:// or /brand/…)</label>
                  <input id={`i-${a.id}`} dir="ltr" className={inputCls} value={a.imageUrl ?? ""} maxLength={LIMITS.image} onChange={(e) => patch(a.id, { imageUrl: e.target.value.trim() === "" ? null : e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-text-muted" htmlFor={`s-${a.id}`}>Starts (your local time, optional)</label>
                  <input id={`s-${a.id}`} type="datetime-local" className={inputCls} value={toLocalInput(a.startsAt)} onChange={(e) => patch(a.id, { startsAt: fromLocalInput(e.target.value) })} />
                </div>
                <div>
                  <label className="text-xs text-text-muted" htmlFor={`e-${a.id}`}>Ends (your local time, optional)</label>
                  <input id={`e-${a.id}`} type="datetime-local" className={inputCls} value={toLocalInput(a.endsAt)} onChange={(e) => patch(a.id, { endsAt: fromLocalInput(e.target.value) })} />
                </div>
              </div>

              <fieldset className="mt-3">
                <legend className="text-xs text-text-muted">Audience</legend>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {AUDIENCES.map((k) => (
                    <label key={k} className="inline-flex items-center gap-2">
                      <input type="checkbox" checked={a.audience.includes(k)} disabled={a.linkedToAnnualPromo && k === "elite"} onChange={() => toggleAud(a, k)} /> {AUD_LABEL[k]}
                    </label>
                  ))}
                  <button type="button" className="text-xs text-gold underline disabled:opacity-50" disabled={a.linkedToAnnualPromo} onClick={() => patch(a.id, { audience: [...AUDIENCES] })}>Everyone</button>
                </div>
              </fieldset>
              <label className="mt-3 inline-flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={a.linkedToAnnualPromo} onChange={(e) => patch(a.id, e.target.checked ? { linkedToAnnualPromo: true, audience: a.audience.filter((x) => x !== "elite") } : { linkedToAnnualPromo: false })} />
                <span>Linked to the annual ELITE offer: shown only while that offer is running, and never to ELITE members.</span>
              </label>

              {pv?.id === a.id && meta && (
                <div className="mt-4 rounded-xl border border-line bg-bg p-4">
                  <div role="group" aria-label="Preview language" className="mb-3 inline-flex gap-1 rounded-lg border border-line p-0.5">
                    {LANGS.map((l) => (
                      <button key={l} type="button" aria-pressed={pv.lang === l} onClick={() => setPv({ id: a.id, lang: l })} className={`rounded-md px-2.5 py-1 text-xs font-semibold ${pv.lang === l ? "bg-gold/15 text-gold" : "text-text-muted"}`}>{l.toUpperCase()}</button>
                    ))}
                  </div>
                  <div className="max-w-sm"><AnnouncementCard a={toPublic(a, meta.vars)} lang={pv.lang} preview /></div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
