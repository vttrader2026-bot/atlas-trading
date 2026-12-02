// DCA-DUE-v1: which scheduled DCA purchases are due. Pure and read-only: it never records, edits or creates anything.
// A due purchase stays due until the member records that slot's purchase (or closes the plan); nothing is stored about the reminder.
import { isPlanActive, planProgress } from "./dca";
import type { InvestorDoc } from "./model";

export type DueSlot = { planId: string; slot: string };

/** Today in UTC as YYYY-MM-DD (plan dates have no time zone, so due dates are evaluated in UTC). */
export const utcToday = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 10);

export type DueDetail = DueSlot & { planName: string; asset: string; date: string; amount: number };

/** Initial and recurring slots of ACTIVE plans whose date has come (<= today, UTC) and that have no recorded purchase yet, with what the member needs to see (plan, date, amount). Dip levels have no date and are never due. Oldest first. */
export function dueDcaDetails(doc: Pick<InvestorDoc, "plans" | "purchases">, today: string): DueDetail[] {
  const out: DueDetail[] = [];
  for (const plan of doc.plans) {
    if (!isPlanActive(plan, doc.purchases)) continue;
    for (const s of planProgress(plan, [...doc.purchases], today, null).slots) {
      if (s.kind !== "dip" && s.status === "due" && s.date) out.push({ planId: plan.id, slot: s.key, planName: plan.name, asset: plan.asset, date: s.date, amount: s.amount });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** The due slots alone (same rule as dueDcaDetails). */
export const dueDcaSlots = (doc: Pick<InvestorDoc, "plans" | "purchases">, today: string): DueSlot[] =>
  dueDcaDetails(doc, today).map(({ planId, slot }) => ({ planId, slot }));
