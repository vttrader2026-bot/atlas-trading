// Loads translation dictionaries one language at a time.
// English is bundled (the server-rendered HTML is English, and it is the fallback for any missing key).
// Arabic and French are separate chunks, downloaded only when that language is saved or selected.
import { en } from "./en";
import { headersEn as headersEnBase } from "./parts/headers.en";
import { headersExtraEn } from "./parts/headersExtra.en";
import type { Dict, Lang } from "./types";

/** Deep-merges override groups (later wins, base untouched). Used only for the override layer below, never for the dictionaries. */
export function mergeDict(base: Dict, over: Dict): Dict {
  const out: Dict = { ...base };
  for (const [k, v] of Object.entries(over)) {
    const b = out[k];
    out[k] = typeof v === "string" || typeof b !== "object" || b === null ? v : mergeDict(b, v);
  }
  return out;
}

const cache: Partial<Record<Lang, Dict>> = { en };

/**
 * HEADERS-v1: copy that wins over the main dictionary for the same key and adds new keys (page headers, Arabic terminology).
 * English is bundled; Arabic and French load with their language (see loadOverrides), so only the language in use is downloaded.
 * The dictionaries themselves are not changed: makeT() looks here first.
 */
const headersEn: Dict = mergeDict(headersEnBase, headersExtraEn);
const overrides: Partial<Record<Lang, Dict>> = { en: headersEn };
const overrideLoaders: Record<Exclude<Lang, "en">, () => Promise<Dict>> = {
  ar: () => Promise.all([import("./parts/headers.ar"), import("./parts/headersExtra.ar")]).then(([h, x]) => mergeDict(mergeDict(mergeDict(h.headersAr, h.headersArNav), h.headersArTerms), x.headersExtraAr)),
  fr: () => Promise.all([import("./parts/headers.fr"), import("./parts/headersExtra.fr")]).then(([h, x]) => mergeDict(h.headersFr, x.headersExtraFr)),
};
const inflight: Partial<Record<Lang, Promise<Dict>>> = {};

export const englishDict: Dict = en;

/** The dictionary if it is already in memory, otherwise undefined. */
export function getLoadedDict(lang: Lang): Dict | undefined {
  return cache[lang];
}

/** Puts a dictionary in memory without downloading it (tests, and tooling that already has all three). */
export function registerDict(lang: Lang, dict: Dict): void {
  cache[lang] = dict;
}

const importers: Record<Exclude<Lang, "en">, () => Promise<Dict>> = {
  ar: () => import("./ar").then((m) => m.default),
  fr: () => import("./fr").then((m) => m.default),
};

/** Resolves with the dictionary. A failed download is not cached, so the next call retries. */
export function loadDict(lang: Lang): Promise<Dict> {
  const hit = cache[lang];
  if (hit) return Promise.resolve(hit);
  const pending = inflight[lang];
  if (pending) return pending;
  const p = importers[lang as Exclude<Lang, "en">]()
    .then(async (d) => {
      // The header/terminology overrides come with the language. If they fail to load the language still works with the main dictionary.
      if (!overrides[lang]) {
        try { overrides[lang] = await overrideLoaders[lang as Exclude<Lang, "en">](); } catch { /* main dictionary only */ }
      }
      cache[lang] = d;
      return d;
    })
    .finally(() => {
      delete inflight[lang];
    });
  inflight[lang] = p;
  return p;
}

/** Starts downloading every language that is not in memory yet. Errors are ignored: the switch itself retries. */
export function preloadLanguages(): void {
  for (const l of ["ar", "fr"] as const) if (!cache[l]) loadDict(l).catch(() => {});
}

/** Finds a string by dotted path. Undefined when the key is missing or points at a group instead of text. */
export function lookup(dict: Dict, path: string): string | undefined {
  let node: string | Dict = dict;
  for (const part of path.split(".")) {
    if (typeof node === "string") return undefined;
    const next: string | Dict | undefined = node[part];
    if (next === undefined) return undefined;
    node = next;
  }
  return typeof node === "string" ? node : undefined;
}

/** Translator for one language: its own text, then English, then the key itself (the old behaviour for a missing key). */
export function makeT(dict: Dict, lang: Lang): (path: string) => string {
  return (path) => {
    const own = overrides[lang];
    const fromOverride = own ? lookup(own, path) : undefined;
    if (fromOverride !== undefined) return fromOverride;
    const text = lookup(dict, path);
    if (text !== undefined) return text;
    if (lang === "en") return path;
    return lookup(headersEn, path) ?? lookup(englishDict, path) ?? path;
  };
}
