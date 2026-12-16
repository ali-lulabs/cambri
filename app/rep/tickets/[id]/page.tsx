import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Pencil } from "lucide-react";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getTicket } from "@/lib/tickets/queries";
import { Alert, Card, CardHeader, buttonClass } from "@/components/ui";
import { MoreProducts } from "@/components/MoreProducts";
import { StatusBadge } from "@/components/StatusBadge";
import { StageProgress } from "@/components/StageProgress";
import { TicketDetails } from "@/components/TicketDetails";
import { Timeline } from "@/components/Timeline";

export default async function RepTicket({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; edited?: string }>;
}) {
  const { id } = await params;
  const { created, edited } = await searchParams;
  const [result, profile] = await Promise.all([getTicket(id), getProfile()]);
  if (!result) notFound();
  const { ticket, events } = result;
  const canEdit = !!profile && can(profile, "tickets.edit");

  return (
    <div className="space-y-4">
      <Link href="/rep" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" aria-hidden /> My returns
      </Link>

      {created && (
        <Alert tone="success">
          Complaint <strong>{ticket.ticket_no}</strong> submitted. Support has been notified on their dashboard.
        </Alert>
      )}
      {edited && <Alert tone="success">Changes saved. They are listed under Activity.</Alert>}

      <Card className="p-5">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="font-mono text-sm text-slate-500">{ticket.ticket_no}</p>
            <h1 className="text-lg font-semibold text-slate-900">
              {ticket.product.name}
              <MoreProducts count={ticket.items.length} />
            </h1>
          </div>
          <StatusBadge status={ticket.status} />
        </div>
        <StageProgress status={ticket.status} />
        {canEdit && (
          <Link href={`/rep/tickets/${ticket.id}/edit`} className={buttonClass("secondary", "md", "mt-4 w-full")}>
            <Pencil className="size-4" aria-hidden /> Edit ticket
          </Link>
        )}
      </Card>

      <Card>
        <CardHeader title="Details" />
        <div className="px-5 py-1">
          <TicketDetails ticket={ticket} showStore={false} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Activity" subtitle="Every step, who did it and when" />
        <div className="p-5">
          <Timeline events={events} />
        </div>
      </Card>
    </div>
  );
}
