// ATLAS-GUIDE-PKG2-v1: the pure brain of the Atlas Guide. Saved profile + current page + sign-in state in, a small scripted model out.
// No network, no AI. It reuses the Package 1 engine (personalPath), so Beginner and Trader differ exactly as on the Personalize screen.
import { getLesson, lessons, type Lesson } from "@/lib/academy-content";
import { ACADEMY_HREF, personalPath, type GuideTool } from "@/lib/atlasGuide";
import { TIPS, GUIDE_UI } from "@/lib/guideCopy";
import type { Experience, Interest, StoredInterest } from "@/lib/interest";
import type { L3 } from "@/lib/personalizeCopy";

export type GuideLink = {
  kind: "tool" | "lesson" | "workflow" | "academy" | "videos" | "signup";
  href: string;
  /** Existing site translation key (tools). */
  labelKey?: string;
  /** Own text (everything else). */
  text?: L3;
  /** True only for destinations that need an account to open at all. */
  accountRequired?: boolean;
};
export type GuideTip = { what: L3; account?: L3; action?: { href: string; text: L3 } };
export type GuideModel = {
  state: "new" | "interest-only" | "full";
  experience: Experience | null;
  interest: Interest | null;
  next: GuideLink[];
  tip: GuideTip | null;
  /** Shown only to a signed-out visitor, and only when the tip says an action needs an account. */
  signup: GuideLink | null;
};

const MAX_NEXT = 4;
const SIGNUP: GuideLink = { kind: "signup", href: "/sign-up", text: GUIDE_UI.createAccount };
const base = (href: string) => href.split("#")[0].split("?")[0];

const toolLink = (t: GuideTool): GuideLink => ({ kind: "tool", href: t.href, labelKey: t.labelKey, accountRequired: t.access === "account-required" });
const lessonLink = (l: Lesson): GuideLink => ({ kind: "lesson", href: `/academy/${l.slug}`, text: l.title });

/** The tip for a page: a fixed one for each real route, or one built from the lesson (and its real linked tool) on /academy/<slug>. */
export function tipFor(pathname: string | null | undefined): GuideTip | null {
  if (!pathname) return null;
  const p = base(pathname).replace(/\/+$/, "") || "/";
  const m = /^\/academy\/([^/]+)$/.exec(p);
  if (m) {
    const lesson = getLesson(m[1]);
    if (!lesson || !lesson.ready) return null;
    return { what: lesson.summary, action: lesson.linkedTool ? { href: lesson.linkedTool.href, text: lesson.linkedTool.ctaText } : undefined };
  }
  return TIPS[p] ? { ...TIPS[p] } : null;
}

export function buildGuide(input: { profile: StoredInterest; pathname: string | null | undefined; signedIn: boolean | null }): GuideModel {
  const { profile, pathname, signedIn } = input;
  const interest = profile.interest ?? null;
  const experience = profile.experience ?? null;
  const tip = tipFor(pathname);
  const here = base(pathname ?? "").replace(/\/+$/, "") || "/";

  let candidates: GuideLink[];
  if (!interest) {
    candidates = [
      { kind: "workflow", href: "/workflow", text: GUIDE_UI.workflowGuided },
      { kind: "academy", href: ACADEMY_HREF, text: GUIDE_UI.academy },
    ];
  } else {
    const path = personalPath({ experience: experience ?? "beginner", interest });
    const T = path.tools.map(toolLink);
    const Ls = path.lessons.map(lessonLink);
    const WF: GuideLink = { kind: "workflow", href: path.workflow.href, text: path.experience === "beginner" ? GUIDE_UI.workflowGuided : GUIDE_UI.workflowDirect };
    const ACA: GuideLink[] = path.destinations.includes("academy") ? [{ kind: "academy", href: ACADEMY_HREF, text: GUIDE_UI.academy }] : [];
    candidates = path.experience === "beginner"
      ? [Ls[0], T[0], WF, Ls[1], T[1], ...Ls.slice(2), ...T.slice(2), ...ACA]
      : [T[0], Ls[0], WF, T[1], Ls[1], ...T.slice(2), ...Ls.slice(2), ...ACA];
  }
  const seen = new Set<string>();
  const next = candidates.filter((c): c is GuideLink => !!c).filter((c) => {
    const b = base(c.href);
    if (b === here || seen.has(c.href)) return false;
    seen.add(c.href);
    return true;
  }).slice(0, MAX_NEXT);

  const showAccount = signedIn === false && !!tip?.account;
  return {
    state: !interest ? "new" : experience ? "full" : "interest-only",
    experience, interest, next,
    tip: tip ? { ...tip, account: showAccount ? tip.account : undefined } : null,
    signup: showAccount ? SIGNUP : null,
  };
}

export const READY_LESSON_SLUGS = lessons.filter((l) => l.ready).map((l) => l.slug);
