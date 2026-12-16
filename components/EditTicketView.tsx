import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { getProductTypes, getTicket } from "@/lib/tickets/queries";
import type { ProductModel } from "@/lib/types";
import { ComplaintForm } from "@/app/rep/new/ComplaintForm";
import { StatusBadge } from "./StatusBadge";
import { Card } from "./ui";

/**
 * The edit screen for a ticket, used under /support and /rep. Needs the "Edit tickets"
 * permission (managers always have it); others are sent back to the ticket.
 */
export async function EditTicketView({ id, ticketHref }: { id: string; ticketHref: string }) {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  if (!can(profile, "tickets.edit")) redirect(ticketHref);
  const result = await getTicket(id);
  if (!result) notFound();
  const { ticket } = result;

  const supabase = await createClient();
  const [{ data }, types] = await Promise.all([
    supabase.from("product_models").select("*").eq("active", true).order("model_code"),
    getProductTypes(),
  ]);
  // Keep models already on the ticket choosable, even if they were deactivated since.
  const active = (data ?? []) as ProductModel[];
  const onTicket = ticket.items.map((i) => i.product).filter((p) => !active.some((a) => a.id === p.id));
  const products = [...active, ...onTicket.filter((p, i) => onTicket.findIndex((q) => q.id === p.id) === i)];

  return (
    <div className="max-w-xl">
      <Link href={ticketHref} className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" aria-hidden /> Back to ticket
      </Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold text-slate-900">
          Edit <span className="font-mono">{ticket.ticket_no}</span>
        </h1>
        <StatusBadge status={ticket.status} />
      </div>
      <p className="-mt-3 mb-5 text-sm text-slate-500">
        {ticket.store.name}. Changes are saved together and listed on the ticket&apos;s activity.
      </p>
      <Card className="p-5">
        <ComplaintForm
          products={products}
          types={types}
          cancelHref={ticketHref}
          canAddProduct={can(profile, "products.add")}
          canAddType={can(profile, "products.add_type")}
          ticket={{
            id: ticket.id,
            storeManagerName: ticket.store_manager_name,
            items: ticket.items.map((i) => ({
              id: i.id,
              productId: i.product_model_id,
              serial: i.serial_no,
              quantity: i.quantity ?? 1,
              issue: i.issue_description,
              decided: i.under_warranty !== null,
            })),
          }}
        />
      </Card>
    </div>
  );
}
