import { requireRole, STAFF_ROLES } from "@/lib/auth";
import { EditTicketView } from "@/components/EditTicketView";

export const metadata = { title: "Edit ticket" };

export default async function EditStaffTicket({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(STAFF_ROLES);
  const { id } = await params;
  return <EditTicketView id={id} ticketHref={`/support/tickets/${id}`} />;
}
