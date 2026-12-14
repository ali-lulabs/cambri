"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Search, TrendingDown, TrendingUp } from "lucide-react";
import type { Attention } from "@/lib/insights/products";
import { fmtDate } from "@/lib/format";
import { AttentionBadge } from "./AttentionBadge";
import { Card, EmptyState, Input, cn } from "./ui";

export type InsightRow = {
  id: string;
  code: string;
  name: string;
  type: string;
  active: boolean;
  total: number;
  last30: number;
  prev30: number;
  last90: number;
  replaced: number;
  stores: number;
  lastAt: string | null;
  attention: Attention[];
};

type SortKey = "code" | "last30" | "last90" | "total" | "replaced" | "stores" | "lastAt";
const COLUMNS: { key: SortKey; label: string; numeric?: boolean; hint?: string }[] = [
  { key: "code", label: "Product" },
  { key: "last30", label: "Last 30 days", numeric: true, hint: "Warranty claims logged in the last 30 days, with the change from the 30 days before" },
  { key: "last90", label: "Last 90 days", numeric: true },
  { key: "total", label: "All time", numeric: true },
  { key: "replaced", label: "Replaced", numeric: true, hint: "Claims that ended with a new unit instead of a repair" },
  { key: "stores", label: "Stores", numeric: true, hint: "How many different stores sent this model back" },
  { key: "lastAt", label: "Last claim", numeric: true },
];

/** Change in claims against the 30 days before. More claims is the bad direction. */
function Trend({ now, before }: { now: number; before: number }) {
  if (now === before) return null;
  const up = now > before;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={cn("ml-1.5 inline-flex items-center gap-0.5 text-xs font-medium", up ? "text-amber-700" : "text-emerald-700")}>
      <Icon className="size-3.5" aria-hidden />
      <span className="sr-only">{up ? "up" : "down"} from</span>
      <span aria-hidden>{up ? "+" : "−"}</span>
      {Math.abs(now - before)}
    </span>
  );
}

/** Every product model with its warranty-claim numbers. Type to search, click a heading to sort. */
export function ProductInsightsTable({ rows }: { rows: InsightRow[] }) {
  const [query, setQuery] = useState("");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "last90", dir: -1 });

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = rows.filter((r) => {
      if (flaggedOnly && !r.attention.length) return false;
      const hay = `${r.code} ${r.name} ${r.type}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    const value = (r: InsightRow) => (sort.key === "code" ? r.code.toLowerCase() : sort.key === "lastAt" ? (r.lastAt ?? "") : r[sort.key]);
    return list.sort((a, b) => {
      const x = value(a);
      const y = value(b);
      // Ties fall back to the busiest model, then the code, so the order is stable.
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir || b.total - a.total || a.code.localeCompare(b.code);
    });
  }, [rows, query, flaggedOnly, sort]);

  const flagged = rows.filter((r) => r.attention.length).length;
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: key === "code" ? 1 : -1 }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by model code, name or type…"
            aria-label="Search products"
            className="pl-9"
            autoFocus
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={flaggedOnly}
            onChange={(e) => setFlaggedOnly(e.target.checked)}
            className="size-4 rounded border-slate-300 accent-brand-700"
          />
          Only products needing attention ({flagged})
        </label>
        <p className="ml-auto text-sm text-slate-500" role="status">
          {shown.length} of {rows.length} products
        </p>
      </div>

      <Card className="overflow-hidden">
        {shown.length === 0 ? (
          <EmptyState
            title="No products match"
            body={query ? `Nothing found for "${query.trim()}". Try a model code or part of the name.` : "No product is flagged right now."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  {COLUMNS.map((c) => {
                    const active = sort.key === c.key;
                    return (
                      <th
                        key={c.key}
                        scope="col"
                        aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : undefined}
                        className={cn("px-4 py-3", c.numeric && "text-right")}
                      >
                        <button
                          type="button"
                          onClick={() => sortBy(c.key)}
                          title={c.hint}
                          className={cn("inline-flex items-center gap-1 uppercase tracking-wide hover:text-slate-900", active && "text-slate-900")}
                        >
                          {c.label}
                          {active && (sort.dir === 1 ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />)}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((r) => (
                  <tr key={r.id} className="group relative hover:bg-brand-50/50">
                    <td className="px-4 py-3">
                      <Link href={`/manager/products/${r.id}`} className="font-medium text-brand-700 after:absolute after:inset-0">
                        <span className="font-mono">{r.code}</span>
                      </Link>
                      <span className="text-slate-900"> · {r.name}</span>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        {r.type}
                        {!r.active && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">Inactive</span>}
                        {r.attention.map((f) => (
                          <AttentionBadge key={f.kind} flag={f} />
                        ))}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-900">
                      {r.last30}
                      <Trend now={r.last30} before={r.prev30} />
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-900">{r.last90}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-900">{r.total}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{r.replaced}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{r.stores}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-slate-600">{r.lastAt ? fmtDate(r.lastAt) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
