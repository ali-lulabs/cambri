import { createClient } from "@/lib/supabase/server";
import type { ProductModel, TicketStatus } from "@/lib/types";
import type { Claim } from "./products";

type Row = {
  id: string;
  product_model_id: string;
  serial_no: string;
  quantity: number | null;
  issue_description: string;
  resolution: "repair" | "replace" | null;
  ticket: { id: string; ticket_no: string; status: TicketStatus; created_at: string; store: { name: string } | null } | null;
};

const SELECT = `id, product_model_id, serial_no, quantity, issue_description, resolution,
  ticket:tickets(id, ticket_no, status, created_at, store:stores(name))`;
const PAGE = 1000;

/**
 * Every warranty claim (see lib/insights/products.ts), newest first; for one model when `modelId` is given.
 * Reads in pages because the API returns at most 1000 rows per request.
 */
export async function getClaims(modelId?: string): Promise<Claim[]> {
  const supabase = await createClient();
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    let query = supabase.from("ticket_items").select(SELECT).eq("under_warranty", true).order("id").range(from, from + PAGE - 1);
    if (modelId) query = query.eq("product_model_id", modelId);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < PAGE) break;
  }
  return rows
    .filter((r) => r.ticket && r.ticket.status !== "REJECTED")
    .map((r) => ({
      itemId: r.id,
      modelId: r.product_model_id,
      serial: r.serial_no,
      quantity: r.quantity ?? 1,
      issue: r.issue_description,
      resolution: r.resolution,
      ticketId: r.ticket!.id,
      ticketNo: r.ticket!.ticket_no,
      status: r.ticket!.status,
      store: r.ticket!.store?.name ?? "Unknown store",
      at: r.ticket!.created_at,
    }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

export async function getAllModels(): Promise<ProductModel[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("product_models").select("*").order("model_code");
  if (error) throw new Error(error.message);
  return (data ?? []) as ProductModel[];
}
