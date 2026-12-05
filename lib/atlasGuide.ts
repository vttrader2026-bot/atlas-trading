// ATLAS-GUIDE-v1: the recommendation engine. Pure data and rules, no UI, no network.
// (experience x interest) -> which EXISTING tools, Academy lessons and Workflow steps to suggest, and which kind of video fits.
// It only suggests: nothing here limits access to anything. Every tool is a real route, every lesson a real Academy slug
// (both are checked by tests), and videos are only ever picked from the PUBLISHED list the caller passes in.
//
// Two different kinds of "learning" are kept apart on purpose:
//   - learn CRYPTO / TRADING      -> Academy lessons and videos with topic "education"
//   - learn HOW TO USE ATLAS      -> videos with topic "platform" (optionally tied to one tool)
import { isPrivatePath } from "@/lib/privateRoutes";
import { lessons, type Lesson } from "@/lib/academy-content";
import type { Experience, Interest } from "@/lib/interest";
import type { Video, VideoTool } from "@/lib/videos";

export type ToolAccess = "open" | "account-actions" | "account-required";
export type GuideTool = {
  key: VideoTool;
  href: string;
  /** Existing translation key (the site's own navigation strings). */
  labelKey: string;
  /** open = usable as a visitor; account-actions = opens for visitors but running/saving needs a free account; account-required = sign-in first. */
  access: ToolAccess;
};

/** The tools Atlas really has, keyed like the optional video `tool` field. */
export const TOOLS: Record<VideoTool, GuideTool> = {
  radar: { key: "radar", href: "/radar", labelKey: "nav.radar", access: "open" },
  "market-intelligence": { key: "market-intelligence", href: "/market-intelligence", labelKey: "nav.marketIntel", access: "open" },
  analyzer: { key: "analyzer", href: "/analyzer", labelKey: "nav.analyzer", access: "account-actions" },
  "trade-plan": { key: "trade-plan", href: "/trade-plan", labelKey: "nav.tradePlan", access: "account-actions" },
  risk: { key: "risk", href: "/risk", labelKey: "nav.riskCalculator", access: "open" },
  journal: { key: "journal", href: "/journal", labelKey: "nav.journal", access: "account-required" },
  watchlist: { key: "watchlist", href: "/watchlist", labelKey: "nav.watchlist", access: "account-actions" },
  "trade-feed": { key: "trade-feed", href: "/trade-feed", labelKey: "nav.tradeFeed", access: "open" },
  investor: { key: "investor", href: "/investor", labelKey: "investor.footerLink", access: "account-required" },
};

export const WORKFLOW_STEPS = ["discover", "analyze", "plan", "execute", "manage", "review"] as const;
export type WorkflowStepKey = (typeof WORKFLOW_STEPS)[number];

export const ACADEMY_HREF = "/academy";
export const VIDEOS_HREF = "/videos";
export type Destination = "academy" | "videos";

export type Profile = { experience: Experience | null | undefined; interest: Interest | null | undefined };

export type Recommendation = {
  /** Which parts of the profile were actually given. When experience is unknown the beginner suggestions are used (the safest start). */
  known: { experience: boolean; interest: boolean };
  tools: VideoTool[];
  /** Academy lesson slugs (all exist and are ready; see tests). */
  lessons: string[];
  workflowSteps: WorkflowStepKey[];
  destinations: Destination[];
  /** Which videos fit: Atlas tutorials (how to use Atlas) and/or crypto education. */
  videos: { platform: boolean; platformTools: VideoTool[]; education: boolean };
};

const BASICS = lessons.filter((l) => l.section === "basics" && l.ready).map((l) => l.slug);
const ALL_STEPS: WorkflowStepKey[] = [...WORKFLOW_STEPS];

type Entry = Omit<Recommendation, "known">;
const none: Entry = { tools: [], lessons: [], workflowSteps: [], destinations: [], videos: { platform: false, platformTools: [], education: false } };

const MATRIX: Record<Interest, Record<Experience, Entry>> = {
  spot: {
    beginner: {
      tools: ["radar", "analyzer", "trade-plan"],
      lessons: ["what-is-crypto", "reading-candlesticks", "risk-percentage"],
      workflowSteps: ["discover", "analyze", "plan"],
      destinations: [],
      videos: { platform: true, platformTools: ["radar", "analyzer", "trade-plan"], education: true },
    },
    trader: {
      tools: ["analyzer", "radar", "trade-plan", "risk"],
      lessons: ["breakout-retest", "relative-strength-btc", "position-sizing"],
      workflowSteps: ["analyze", "plan", "manage"],
      destinations: [],
      videos: { platform: true, platformTools: ["analyzer", "radar", "trade-plan", "risk"], education: false },
    },
  },
  invest: {
    beginner: {
      tools: ["market-intelligence", "investor"],
      lessons: ["investing-vs-trading", "what-is-crypto"],
      workflowSteps: ["discover"],
      destinations: [],
      videos: { platform: true, platformTools: ["market-intelligence", "investor"], education: true },
    },
    trader: {
      tools: ["market-intelligence", "investor"],
      lessons: ["investing-vs-trading", "relative-strength-btc"],
      workflowSteps: ["discover"],
      destinations: [],
      videos: { platform: true, platformTools: ["market-intelligence", "investor"], education: false },
    },
  },
  learn: {
    beginner: {
      tools: [],
      lessons: BASICS,
      workflowSteps: ["discover"],
      destinations: ["academy", "videos"],
      videos: { platform: true, platformTools: [], education: true },
    },
    trader: {
      tools: [],
      lessons: ["breakout-retest", "stop-loss", "trade-plan-checklist"],
      workflowSteps: ["analyze", "plan"],
      destinations: ["academy", "videos"],
      videos: { platform: true, platformTools: [], education: true },
    },
  },
  // "Explore Everything": the normal, unpersonalised experience: no suggestions, the whole path.
  explore: {
    beginner: { ...none, workflowSteps: ALL_STEPS },
    trader: { ...none, workflowSteps: ALL_STEPS },
  },
};

/** What to suggest for this visitor. Without an interest there is nothing to personalise, so nothing is suggested. */
export function recommend(profile: Profile): Recommendation {
  const known = { experience: !!profile.experience, interest: !!profile.interest };
  if (!profile.interest) return { known, ...none };
  const e = MATRIX[profile.interest][profile.experience ?? "beginner"];
  return { known, tools: [...e.tools], lessons: [...e.lessons], workflowSteps: [...e.workflowSteps], destinations: [...e.destinations], videos: { ...e.videos, platformTools: [...e.videos.platformTools] } };
}

/** The recommended lessons that really exist and are ready (a removed or unfinished lesson can never be linked). */
export function recommendedLessons(rec: Recommendation): Lesson[] {
  return rec.lessons.map((slug) => lessons.find((l) => l.slug === slug)).filter((l): l is Lesson => !!l && l.ready);
}

export type StartLink = { href: string; labelKey: string; kind: "tool" | "academy" | "videos"; primary?: boolean };
/** The short "Good places to start" list shown after Personalize. Academy is the primary action for Learning. */
export function startHere(profile: Profile): StartLink[] {
  const rec = recommend(profile);
  const out: StartLink[] = [];
  if (rec.destinations.includes("academy")) out.push({ href: ACADEMY_HREF, labelKey: "welcome.academy", kind: "academy", primary: true });
  for (const k of rec.tools) out.push({ href: TOOLS[k].href, labelKey: TOOLS[k].labelKey, kind: "tool" });
  if (rec.destinations.includes("videos")) out.push({ href: VIDEOS_HREF, labelKey: "welcome.videos", kind: "videos" });
  return out;
}

// ---------- videos (only from the published list the caller passes in) ----------

const newestFirst = (list: { v: Video; i: number }[]) => [...list].sort((a, b) => (b.v.publishedAt ?? 0) - (a.v.publishedAt ?? 0) || a.i - b.i).map((x) => x.v);

export type VideoPicks = {
  /** Atlas tutorials: how to use Atlas. Ones for a recommended tool first, then general ones. */
  platform: Video[];
  /** Crypto education (topic "education"). */
  education: Video[];
  /** Not classified yet: only offered as extra learning material, never described as an Atlas tutorial. */
  other: Video[];
};

export function pickVideos(rec: Recommendation, published: Video[], limit = 3): VideoPicks {
  const all = published.map((v, i) => ({ v, i }));
  const wanted = rec.videos.platformTools;
  const platform = rec.videos.platform
    ? newestFirst(all.filter(({ v }) => v.topic === "platform" && (!v.tool || wanted.includes(v.tool))))
    : [];
  platform.sort((a, b) => {
    const ra = a.tool ? wanted.indexOf(a.tool) : wanted.length, rb = b.tool ? wanted.indexOf(b.tool) : wanted.length;
    return ra - rb; // Array.prototype.sort is stable: newest-first order is kept inside each group
  });
  const education = rec.videos.education ? newestFirst(all.filter(({ v }) => v.topic === "education")) : [];
  const other = rec.videos.education && education.length < limit
    ? newestFirst(all.filter(({ v }) => !v.topic && (v.category === "academy" || v.category === "tutorials")))
    : [];
  return { platform: platform.slice(0, limit), education: education.slice(0, limit), other: other.slice(0, Math.max(0, limit - education.length)) };
}

/** The newest published Atlas tutorial for one tool, or null. (Used to attach a tutorial to a lesson's tool link.) */
export function platformVideoFor(tool: VideoTool, published: Video[]): Video | null {
  return newestFirst(published.map((v, i) => ({ v, i })).filter(({ v }) => v.topic === "platform" && v.tool === tool))[0] ?? null;
}

// ---------- access hints (display only; access control stays in proxy.ts and the APIs) ----------

/** True when opening this tool as a visitor leads to sign-in or when its main action needs a free account. */
export const needsAccount = (tool: VideoTool): boolean => TOOLS[tool].access !== "open";

/** Consistency used by the tests: account-required tools are exactly the private routes. */
export const isAccountRequired = (tool: VideoTool): boolean => isPrivatePath(TOOLS[tool].href);
