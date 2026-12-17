import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, FileText, Pencil } from "lucide-react";
import { getActiveDispatchers, getTicket } from "@/lib/tickets/queries";
import { STAFF_ROLES, requireRole } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { can, canReviewAllStores } from "@/lib/permissions";
import { ActionPanel } from "@/components/ActionPanel";
import { ChargePanel } from "@/components/ChargePanel";
import { ReopenPanel } from "@/components/ReopenPanel";
import { StatusBadge } from "@/components/StatusBadge";
import { StageProgress } from "@/components/StageProgress";
import { TicketDetails } from "@/components/TicketDetails";
import { Timeline } from "@/components/Timeline";
import { Alert, Card, CardHeader, buttonClass } from "@/components/ui";

export default async function SupportTicket({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; edited?: string; reopened?: string }>;
}) {
  const { id } = await params;
  const { created, edited, reopened } = await searchParams;
  // Store reps with admin rights can enter the staff area, but use /rep for tickets.
  const profile = await requireRole(STAFF_ROLES);
  const [result, dispatchers] = await Promise.all([getTicket(id), getActiveDispatchers()]);
  if (!result) notFound();
  const { ticket, events } = result;

  // Mirrors the database rules in can_review_store() / is_staff().
  const canReview = canReviewAllStores(profile) || (profile.role === "area_rep" && ticket.store.area_rep_id === profile.id);
  const canLogistics = profile.role === "support" || profile.role === "manager";
  const canEdit = can(profile, "tickets.edit");
  const closed = ticket.status === "REJECTED" || ticket.status === "DELIVERED";
  const canReopen = closed && can(profile, "tickets.reopen");
  const reviewer = ticket.store.area_rep ? `${ticket.store.area_rep.full_name} (area rep) or a manager` : "A manager";

  const slips = [
    ticket.pickup_dispatcher_id && { type: "pickup", label: "Pickup slip", who: ticket.pickup?.name },
    ticket.return_dispatcher_id && { type: "return", label: "Return slip", who: ticket.ret?.name },
  ].filter(Boolean) as { type: string; label: string; who?: string }[];

  return (
    <>
      <Link href="/support" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" aria-hidden /> Ticket queue
      </Link>

      {created && (
        <div className="mb-4">
          <Alert tone="success">
            Ticket <strong>{ticket.ticket_no}</strong> logged for {ticket.store.name}.
          </Alert>
        </div>
      )}
      {edited && (
        <div className="mb-4">
          <Alert tone="success">Changes saved. They are listed under Activity.</Alert>
        </div>
      )}
      {reopened && (
        <div className="mb-4">
          <Alert tone="success">Ticket reopened. It is back in review; the reason is listed under Activity.</Alert>
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-xl font-semibold text-slate-900 sm:text-2xl">{ticket.ticket_no}</h1>
            <StatusBadge status={ticket.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {ticket.product.name}
            {ticket.items.length > 1 && ` and ${ticket.items.length - 1} more`} · {ticket.store.name} · logged {fmtDateTime(ticket.created_at)}
          </p>
        </div>
        {canEdit && (
          <Link href={`/support/tickets/${ticket.id}/edit`} className={buttonClass("secondary", "md")}>
            <Pencil className="size-4" aria-hidden /> Edit ticket
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-6">
          <Card className="p-5">
            <StageProgress status={ticket.status} />
          </Card>
          <Card>
            <CardHeader title="Details" />
            <div className="px-5 py-1">
              <TicketDetails ticket={ticket} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Activity" subtitle="Audit trail of every step" />
            <div className="p-5">
              <Timeline events={events} />
            </div>
          </Card>
        </div>

        <div className="space-y-6 lg:sticky lg:top-8 lg:self-start">
          {canReopen && (
            <Card className="p-5">
              <ReopenPanel ticketId={ticket.id} status={ticket.status} />
            </Card>
          )}
          {/* A closed ticket the user can reopen shows the reopen card instead of 'closed'. */}
          {!canReopen && (
            <Card className="p-5">
              <ActionPanel
                ticketId={ticket.id}
                status={ticket.status}
                items={ticket.items}
                dispatchers={dispatchers}
                canReview={canReview}
                canLogistics={canLogistics}
                reviewer={reviewer}
              />
            </Card>
          )}
          {/* Also after an edit added a product that still needs a warranty decision. */}
          {(ticket.under_warranty !== null || ticket.items.some((i) => i.under_warranty !== null)) && (
            <Card>
              <CardHeader title="Warranty & payment" />
              <ChargePanel ticket={ticket} editable={canReview} />
            </Card>
          )}
          {slips.length > 0 && (
            <Card>
              <CardHeader title="Slips" subtitle="Print, or show on a phone. The store can scan the QR code to check it." />
              <ul className="divide-y divide-slate-100">
                {slips.map((s) => (
                  <li key={s.type} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <FileText className="size-5 shrink-0 text-brand-600" aria-hidden />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900">{s.label}</p>
                        <p className="truncate text-xs text-slate-500">{s.who}</p>
                      </div>
                    </div>
                    <a
                      href={`/api/tickets/${ticket.id}/slip?type=${s.type}`}
                      target="_blank"
                      rel="noopener"
                      className={buttonClass("secondary", "sm")}
                    >
                      Open PDF
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
