"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import type { Claim } from "@/lib/insights/products";
import { STATUS_LABEL } from "@/lib/tickets/status";
import { fmtDate } from "@/lib/format";
import { Input, cn } from "./ui";

const SHOW = 25;

/** The faults reported for one product, newest first, as the store wrote them. Type to filter. */
export function ClaimList({ claims }: { claims: Claim[] }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matched = claims.filter((c) => {
    const hay = `${c.issue} ${c.serial} ${c.store} ${c.ticketNo}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const shown = all || words.length ? matched : matched.slice(0, SHOW);

  return (
    <div>
      {claims.length > 5 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
          <div className="relative min-w-52 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search faults, e.g. motor, noise, heating…"
              aria-label="Search reported faults"
              className="pl-9"
            />
          </div>
          {words.length > 0 && (
            <p className="text-sm text-slate-500" role="status">
              {matched.length} of {claims.length} claims mention this
            </p>
          )}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">No reported fault matches &quot;{query.trim()}&quot;.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {shown.map((c) => (
            <li key={c.itemId} className="px-5 py-3 text-sm">
              <p className="text-slate-900">{c.issue}</p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <time dateTime={c.at}>{fmtDate(c.at)}</time>
                <span aria-hidden>·</span>
                <Link href={`/support/tickets/${c.ticketId}`} className="font-mono font-medium text-brand-700 hover:underline">
                  {c.ticketNo}
                </Link>
                <span aria-hidden>·</span>
                {c.store}
                <span aria-hidden>·</span>
                <span>
                  S/N <span className="font-mono text-slate-700">{c.serial}</span>
                </span>
                {c.quantity > 1 && (
                  <>
                    <span aria-hidden>·</span>
                    <span className="font-medium text-slate-700">{c.quantity} units</span>
                  </>
                )}
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-medium ring-1 ring-inset",
                    c.resolution === "replace"
                      ? "bg-red-50 text-red-800 ring-red-200"
                      : c.resolution === "repair"
                        ? "bg-teal-50 text-teal-800 ring-teal-200"
                        : "bg-slate-50 text-slate-600 ring-slate-200",
                  )}
                >
                  {c.resolution === "replace" ? "Replaced" : c.resolution === "repair" ? "Repaired" : STATUS_LABEL[c.status]}
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {!all && !words.length && matched.length > SHOW && (
        <div className="border-t border-slate-100 px-5 py-3">
          <button type="button" onClick={() => setAll(true)} className="text-sm font-medium text-brand-700 hover:underline">
            Show all {matched.length} claims
          </button>
        </div>
      )}
    </div>
  );
}
