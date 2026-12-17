import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { STATUS_LABEL } from "@/lib/tickets/status";
import { timeAgo } from "@/lib/format";
import type { TicketStatus } from "@/lib/types";
import { StatusBadge } from "./StatusBadge";
import { Card, CardHeader } from "./ui";

export type OverdueTicket = {
  id: string;
  ticket_no: string;
  status: TicketStatus;
  store: string;
  product: string;
  /** Products on the ticket. */
  count: number;
  /** Whole days open, counted from when it was logged or last reopened. */
  days: number;
  reopened: boolean;
  updated_at: string;
};

/** Manager dashboard: open tickets past the 7-day target, oldest first. */
export function OverdueTickets({ tickets, limitDays }: { tickets: OverdueTicket[]; limitDays: number }) {
  return (
    <section id="overdue" className="mt-6 scroll-mt-6">
      <Card>
        <CardHeader
          title={`Overdue · open more than ${limitDays} days`}
          subtitle="Open tickets that need a push, oldest first. Counted from when the ticket was logged, or last reopened."
        />
        {tickets.length === 0 ? (
          <p className="flex items-center gap-2 px-5 py-4 text-sm text-slate-600">
            <CheckCircle2 className="size-4 text-emerald-600" aria-hidden /> Nothing overdue. Every open ticket is under {limitDays} days old.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {tickets.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/support/tickets/${t.id}`} className="font-mono text-sm font-medium text-brand-700 hover:underline">
                      {t.ticket_no}
                    </Link>
                    <StatusBadge status={t.status} />
                    {t.reopened && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Reopened</span>}
                  </div>
                  <p className="mt-0.5 truncate text-sm text-slate-600">
                    {t.product}
                    {t.count > 1 && ` and ${t.count - 1} more`} · {t.store}
                  </p>
                  <p className="text-xs text-slate-500">
                    Waiting on {t.status === "SUBMITTED" ? "review (area rep or manager)" : `support · ${STATUS_LABEL[t.status]}`} · last update{" "}
                    {timeAgo(t.updated_at)}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums ${
                    t.days >= limitDays * 2 ? "bg-red-50 text-red-700 ring-1 ring-inset ring-red-200" : "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200"
                  }`}
                >
                  <AlertTriangle className="size-3.5" aria-hidden />
                  {t.days} days open
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </section>
  );
}
