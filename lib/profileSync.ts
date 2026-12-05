// ATLAS-GUIDE-v1: client-side saving and account synchronisation of the Personalize profile (interest + experience).
//  - saveProfile: a change is always kept on this device; when signed in it is also sent to the account (merged there, never overwriting other fields).
//  - syncProfile: once per page load per signed-in user, joins what the account has with what the visitor chose before signing up
//    (account value wins per field; missing fields are filled from the device and saved to the account).
// Runs on any page (mounted by components/ProfileSync.tsx), so a visitor who registers and lands anywhere keeps their choices.
import { PROFILE_EVENT, mergeProfile, normalizeInterest, readLocalInterest, reconcileProfile, writeLocalInterest, type ProfilePatch, type StoredInterest } from "@/lib/interest";

const emit = () => { try { window.dispatchEvent(new Event(PROFILE_EVENT)); } catch { /* no window (tests) */ } };

// One request at a time, in order: two quick saves (experience, then interest) can never overwrite each other on the account.
let queue: Promise<unknown> = Promise.resolve();
export function putRemote(patch: ProfilePatch): Promise<StoredInterest | null> {
  const run = async (): Promise<StoredInterest | null> => {
    try {
      const r = await fetch("/api/me/interest", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      return r.ok ? normalizeInterest(await r.json()) : null;
    } catch {
      return null; // the device copy still holds the choice; the next sync attaches it to the account
    }
  };
  const p = queue.then(run, run);
  queue = p;
  return p;
}

/** Records a change on this device and, when signed in, on the account. Returns the profile now saved on this device. */
export function saveProfile(patch: ProfilePatch, signedIn: boolean): StoredInterest {
  const next = mergeProfile(readLocalInterest(), patch);
  writeLocalInterest(next);
  emit();
  if (signedIn) void putRemote(patch);
  return next;
}

const RETRY_AFTER_FAILURE_MS = 30_000;
let state: { uid: string; promise: Promise<StoredInterest> } | null = null;

export function syncProfile(userId: string): Promise<StoredInterest> {
  if (state && state.uid === userId) return state.promise;
  let failed = false;
  const promise = (async (): Promise<StoredInterest> => {
    let server: StoredInterest | null = null;
    try {
      const r = await fetch("/api/me/interest", { cache: "no-store" });
      if (r.ok) server = normalizeInterest(await r.json());
    } catch { /* fall back to the device copy */ }
    const local = readLocalInterest(); // read after the request, so a choice made meanwhile is not lost
    if (!server) { failed = true; return local; }
    const { merged, push } = reconcileProfile(server, local);
    if (JSON.stringify(merged) !== JSON.stringify(local)) { writeLocalInterest(merged); emit(); }
    if (push) await putRemote(push);
    return merged;
  })();
  state = { uid: userId, promise };
  void promise.then(() => { if (failed) setTimeout(() => { if (state?.promise === promise) state = null; }, RETRY_AFTER_FAILURE_MS); });
  return promise;
}

/** Test helper. */
export function resetProfileSyncForTests(): void { state = null; queue = Promise.resolve(); }
