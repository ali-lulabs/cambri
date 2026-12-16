/**
 * Warranty-claim insights per product model, for managers.
 *
 * A "claim" is one product line on a ticket that was approved as under warranty; counts are in units
 * (a line with quantity 3 counts 3).
 * Paid (out-of-warranty) repairs, rejected requests and requests still waiting
 * for review are not counted. Claims are dated by when the complaint was logged.
 */
import type { TicketStatus } from "@/lib/types";

/** One warranty claim: a unit of a model, on a ticket. */
export type Claim = {
  itemId: string;
  modelId: string;
  serial: string;
  /** Units on the line. */
  quantity: number;
  issue: string;
  resolution: "repair" | "replace" | null;
  ticketId: string;
  ticketNo: string;
  status: TicketStatus;
  store: string;
  /** ISO time the complaint was logged. */
  at: string;
};

export type AttentionKind = "rising" | "replaced" | "volume";
export type Attention = { kind: AttentionKind; label: string; detail: string };

export type ModelStats = {
  modelId: string;
  total: number;
  last30: number;
  /** The 30 days before the last 30. */
  prev30: number;
  last90: number;
  repaired: number;
  replaced: number;
  /** Claims on tickets that are not delivered yet. */
  open: number;
  stores: number;
  lastAt: string | null;
  attention: Attention[];
};

const DAY = 86_400_000;

/** When a model is flagged for the manager. Change these to make the flags stricter or looser. */
export const ATTENTION_RULES = {
  /** Rising: at least this many claims in the last 30 days, and more than the 30 days before. */
  risingMin: 2,
  /** Often replaced: at least this many units replaced, and at least this share of finished claims. */
  replacedMin: 2,
  replacedShare: 0.5,
  /** High volume: at least this many claims in the last 90 days. */
  volumeMin: 5,
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function attentionFor(s: Omit<ModelStats, "attention">): Attention[] {
  const out: Attention[] = [];
  if (s.last30 >= ATTENTION_RULES.risingMin && s.last30 > s.prev30) {
    out.push({
      kind: "rising",
      label: "Claims rising",
      detail: `${plural(s.last30, "claim")} in the last 30 days, up from ${s.prev30} in the 30 days before.`,
    });
  }
  const finished = s.repaired + s.replaced;
  if (s.replaced >= ATTENTION_RULES.replacedMin && s.replaced / finished >= ATTENTION_RULES.replacedShare) {
    out.push({
      kind: "replaced",
      label: "Often replaced",
      detail: `${s.replaced} of ${plural(finished, "finished claim")} ended with a new unit instead of a repair.`,
    });
  }
  if (s.last90 >= ATTENTION_RULES.volumeMin) {
    out.push({ kind: "volume", label: "Many claims", detail: `${plural(s.last90, "claim")} in the last 90 days.` });
  }
  return out;
}

/** Stats for every model that has at least one claim. */
export function statsByModel(claims: Claim[], now: number = Date.now()): Map<string, ModelStats> {
  const groups = new Map<string, Claim[]>();
  for (const c of claims) groups.set(c.modelId, [...(groups.get(c.modelId) ?? []), c]);

  const out = new Map<string, ModelStats>();
  for (const [modelId, list] of groups) {
    const age = (c: Claim) => now - new Date(c.at).getTime();
    const units = (l: Claim[]) => l.reduce((sum, c) => sum + c.quantity, 0);
    const base = {
      modelId,
      total: units(list),
      last30: units(list.filter((c) => age(c) <= 30 * DAY)),
      prev30: units(list.filter((c) => age(c) > 30 * DAY && age(c) <= 60 * DAY)),
      last90: units(list.filter((c) => age(c) <= 90 * DAY)),
      repaired: units(list.filter((c) => c.resolution === "repair")),
      replaced: units(list.filter((c) => c.resolution === "replace")),
      open: units(list.filter((c) => c.status !== "DELIVERED" && c.status !== "REJECTED")),
      stores: new Set(list.map((c) => c.store)).size,
      lastAt: list.reduce<string | null>((m, c) => (!m || c.at > m ? c.at : m), null),
    };
    out.set(modelId, { ...base, attention: attentionFor(base) });
  }
  return out;
}

/** Models that need a look, most urgent first: more flags, then more recent claims. */
export function needsAttention(stats: Iterable<ModelStats>): ModelStats[] {
  return [...stats]
    .filter((s) => s.attention.length > 0)
    .sort((a, b) => b.attention.length - a.attention.length || b.last30 - a.last30 || b.last90 - a.last90 || b.total - a.total);
}

/** Claims per calendar month for the last `months` months, oldest first. */
export function claimsByMonth(claims: Claim[], months = 6, now: number = Date.now(), timeZone?: string) {
  const key = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" });
  const label = new Intl.DateTimeFormat("en-GB", { timeZone, month: "short", year: "2-digit" });
  const counts = new Map<string, number>();
  for (const c of claims) {
    const k = key.format(new Date(c.at));
    counts.set(k, (counts.get(k) ?? 0) + c.quantity);
  }
  const out: { label: string; value: number }[] = [];
  const d = new Date(now);
  // Walk back from the 15th so month lengths and timezones can't skip a month.
  const cursor = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 15));
  for (let i = 0; i < months; i++) {
    out.unshift({ label: label.format(cursor), value: counts.get(key.format(cursor)) ?? 0 });
    cursor.setUTCMonth(cursor.getUTCMonth() - 1);
  }
  return out;
}

/** How many claims came from each store, most first. */
export function claimsByStore(claims: Claim[]) {
  const m = new Map<string, number>();
  for (const c of claims) m.set(c.store, (m.get(c.store) ?? 0) + c.quantity);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([label, value]) => ({ label, value }));
}
