import { EditTicketView } from "@/components/EditTicketView";

export const metadata = { title: "Edit ticket" };

export default async function EditRepTicket({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EditTicketView id={id} ticketHref={`/rep/tickets/${id}`} />;
}
