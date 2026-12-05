// WELCOME-v1: the "What brings you to Atlas?" personalization. Pure helpers shared by the popup and the API.
// The choice only drives which existing features are suggested; it never limits access to anything.
export type Interest = "spot" | "invest" | "learn" | "explore";
export const INTERESTS: Interest[] = ["spot", "invest", "learn", "explore"];
export const isInterest = (v: unknown): v is Interest => typeof v === "string" && (INTERESTS as string[]).includes(v);

/** Suggested existing features per interest (labels come from the site's own nav strings). "explore" suggests nothing: normal experience. */
export const RECOMMENDED: Record<Interest, { href: string; label: string; primary?: boolean }[]> = {
  spot: [{ href: "/analyzer", label: "nav.analyzer" }, { href: "/radar", label: "nav.radar" }, { href: "/trade-plan", label: "nav.tradePlan" }],
  invest: [{ href: "/market-intelligence", label: "nav.marketIntel" }, { href: "/investor", label: "investor.footerLink" }],
  learn: [{ href: "/academy", label: "welcome.academy", primary: true }, { href: "/videos", label: "welcome.videos" }], // "welcome.*" labels are defined by the popup itself
  explore: [],
};

// ATLAS-GUIDE-v1: how experienced the visitor says they are. Like the interest it only tunes suggestions; it never limits access.
export type Experience = "beginner" | "trader";
export const EXPERIENCES: Experience[] = ["beginner", "trader"];
export const isExperience = (v: unknown): v is Experience => typeof v === "string" && (EXPERIENCES as string[]).includes(v);

/**
 * The saved profile. `experience` is ABSENT (not null) until the visitor answers, so every record saved before it existed keeps
 * exactly its old shape and meaning. `dismissed` ("maybe later") only applies while no interest has been chosen.
 */
export type StoredInterest = { interest: Interest | null; dismissed: boolean; experience?: Experience };
export const EMPTY_INTEREST: StoredInterest = { interest: null, dismissed: false };
/** Fired (on window) whenever the saved profile changes on this device, so open pages can follow it. */
export const PROFILE_EVENT = "atlas:profile";
export const INTEREST_STORAGE_KEY = "atlas-trading.interest";
export const INTEREST_EVENT = "atlas:personalize"; // fired by the footer link to reopen the popup
/** Pages where the popup may appear on its own: the homepage and where new members land after sign-up. */
export const WELCOME_PATHS = ["/", "/workflow"];

export function normalizeInterest(raw: unknown): StoredInterest {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const interest = isInterest(o.interest) ? o.interest : null;
  return { interest, dismissed: interest ? false : o.dismissed === true, ...(isExperience(o.experience) ? { experience: o.experience } : {}) };
}

/** A change to the profile: any valid subset. Fields that are not present are left exactly as they were. */
export type ProfilePatch = { interest?: Interest; experience?: Experience; dismissed?: true };

/** Validates a request body. Returns null when it holds nothing valid or holds an invalid value. */
export function parseProfilePatch(raw: unknown): ProfilePatch | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const patch: ProfilePatch = {};
  if (o.interest !== undefined) { if (!isInterest(o.interest)) return null; patch.interest = o.interest; }
  if (o.experience !== undefined) { if (!isExperience(o.experience)) return null; patch.experience = o.experience; }
  if (o.dismissed !== undefined) { if (o.dismissed !== true) return null; patch.dismissed = true; }
  return Object.keys(patch).length ? patch : null;
}

/** Applies a patch on top of the current profile without losing anything the patch does not mention. */
export function mergeProfile(current: unknown, patch: ProfilePatch): StoredInterest {
  const cur = normalizeInterest(current);
  return normalizeInterest({
    interest: patch.interest ?? cur.interest,
    experience: patch.experience ?? cur.experience,
    dismissed: patch.dismissed === true || cur.dismissed, // normalizeInterest clears it again while an interest exists
  });
}

/** True when the popup may open on its own: nothing chosen yet and not dismissed. A saved interest with no experience is NOT asked again. */
export const shouldAutoAsk = (p: StoredInterest): boolean => !p.interest && !p.dismissed;

/**
 * Joins the account profile with the one saved on this device (a visitor's choices made before signing up).
 * For each field the account value wins when it exists; otherwise the device value is used and reported in `push` to be saved to the account.
 */
export function reconcileProfile(server: StoredInterest, local: StoredInterest): { merged: StoredInterest; push: ProfilePatch | null } {
  const merged = normalizeInterest({
    interest: server.interest ?? local.interest,
    experience: server.experience ?? local.experience,
    dismissed: server.dismissed || local.dismissed,
  });
  const push: ProfilePatch = {};
  if (!server.interest && local.interest) push.interest = local.interest;
  if (!server.experience && local.experience) push.experience = local.experience;
  if (!merged.interest && merged.dismissed && !server.dismissed) push.dismissed = true;
  return { merged, push: Object.keys(push).length ? push : null };
}
export function readLocalInterest(): StoredInterest {
  try {
    const s = window.localStorage.getItem(INTEREST_STORAGE_KEY);
    return s ? normalizeInterest(JSON.parse(s)) : EMPTY_INTEREST;
  } catch {
    return EMPTY_INTEREST;
  }
}
export function writeLocalInterest(v: StoredInterest): void {
  try {
    window.localStorage.setItem(INTEREST_STORAGE_KEY, JSON.stringify(normalizeInterest(v)));
  } catch {
    /* storage unavailable (private mode): the choice just isn't remembered on this device */
  }
}
