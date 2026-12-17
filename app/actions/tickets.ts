"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getMyStores, getProfile } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { MAX_TICKET_ITEMS } from "@/lib/tickets/status";
import type { TicketStatus } from "@/lib/types";
import type { FormState } from "./auth";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

type ItemInput = { id?: string; product_model_id: string; serial_no: string; issue_description: string; quantity: number };

/**
 * Reads the product lines of the complaint form. One entry per product; the lists
 * (item_id, product_model_id, serial_no, quantity, issue_description) line up by position.
 */
function readItems(formData: FormData): { items: ItemInput[]; store_manager_name: string } | { error: string } {
  const all = (k: string) => formData.getAll(k).map((v) => String(v ?? "").trim());
  const ids = all("item_id");
  const models = all("product_model_id");
  const serials = all("serial_no");
  const quantities = all("quantity");
  const issues = all("issue_description");
  const items = models.map((product_model_id, i) => ({
    id: ids[i] || undefined,
    product_model_id,
    serial_no: (serials[i] ?? "").toUpperCase(),
    issue_description: issues[i] ?? "",
    quantity: Number(quantities[i] || "1"),
  }));
  const store_manager_name = text(formData, "store_manager_name");
  if (!items.length || !store_manager_name || items.some((it) => !it.product_model_id || !it.serial_no || !it.issue_description)) {
    return { error: items.length > 1 ? "Please fill in every field for each product." : "Please fill in every field." };
  }
  if (items.some((it) => !Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > 999)) {
    return { error: "Quantity must be a whole number from 1 to 999." };
  }
  if (items.length > MAX_TICKET_ITEMS) return { error: `A ticket can hold up to ${MAX_TICKET_ITEMS} products.` };
  return { items, store_manager_name };
}

/**
 * Save changes to a ticket: store manager name and its products. Needs the "Edit tickets"
 * permission; the update_ticket() database function checks it again and logs the edit.
 */
export async function updateTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const profile = await getProfile();
  if (!profile) return { error: "Please sign in again." };
  if (!can(profile, "tickets.edit")) return { error: "You don't have permission to edit tickets." };
  const ticketId = text(formData, "ticket_id");
  const parsed = readItems(formData);
  if ("error" in parsed) return { error: parsed.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("update_ticket", {
    p_ticket_id: ticketId,
    p_store_manager_name: parsed.store_manager_name,
    p_items: parsed.items,
  });
  if (error) return { error: error.message };

  revalidatePath(`/support/tickets/${ticketId}`);
  revalidatePath(`/rep/tickets/${ticketId}`);
  revalidatePath("/support");
  revalidatePath("/rep");
  revalidatePath("/manager");
  redirect(`${profile.role === "rep" ? "/rep" : "/support"}/tickets/${ticketId}?edited=1`);
}

/** Send a rejected or delivered ticket back to Submitted, so it is reviewed again. */
export async function reopenTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const profile = await getProfile();
  if (!profile) return { error: "Please sign in again." };
  if (!can(profile, "tickets.reopen")) return { error: "You don't have permission to reopen tickets." };
  const ticketId = text(formData, "ticket_id");
  const reason = text(formData, "reason");
  if (!reason) return { error: "Give a reason for reopening." };
  if (reason.length > 500) return { error: "Keep the reason under 500 characters." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("reopen_ticket", { p_ticket_id: ticketId, p_reason: reason });
  if (error) return { error: error.message };

  revalidatePath(`/support/tickets/${ticketId}`);
  revalidatePath(`/rep/tickets/${ticketId}`);
  revalidatePath("/support");
  revalidatePath("/rep");
  revalidatePath("/manager");
  redirect(`${profile.role === "rep" ? "/rep" : "/support"}/tickets/${ticketId}?reopened=1`);
}

/**
 * Log a new complaint. Store reps log for their own store; area reps for any store
 * they cover (e.g. when a retail store manager calls them); managers for any store.
 */
export async function createTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const profile = await getProfile();
  if (!profile) return { error: "Please sign in again." };

  let storeId: string | null = null;
  if (profile.role === "rep") {
    storeId = profile.store_id;
  } else if (profile.role === "area_rep" || profile.role === "manager") {
    const chosen = text(formData, "store_id");
    const mine = await getMyStores();
    if (!mine.some((s) => s.id === chosen)) return { error: "Choose one of your stores." };
    storeId = chosen;
  }
  if (!storeId) return { error: "You can't log complaints with this account." };

  const parsed = readItems(formData);
  if ("error" in parsed) return { error: parsed.error };

  // create_ticket() saves the ticket and all its products together, or nothing.
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_ticket", {
    p_store_id: storeId,
    p_store_manager_name: parsed.store_manager_name,
    // New tickets have no saved products yet, so no ids.
    p_items: parsed.items.map((it) => ({ ...it, id: undefined })),
  });
  if (error || !id) return { error: error?.message ?? "Could not save the complaint." };

  if (profile.role === "rep") {
    revalidatePath("/rep");
    redirect(`/rep/tickets/${id}?created=1`);
  }
  revalidatePath("/support");
  redirect(`/support/tickets/${id}?created=1`);
}

/** Support moves a ticket to its next step. Rules live in the transition_ticket() DB function. */
export async function transitionTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const ticketId = text(formData, "ticket_id");
  const to = text(formData, "to") as TicketStatus;
  const supabase = await createClient();
  const { error } = await supabase.rpc("transition_ticket", {
    p_ticket_id: ticketId,
    p_to: to,
    p_note: text(formData, "note") || null,
    p_dispatcher_id: text(formData, "dispatcher_id") || null,
    p_replacement_serial: text(formData, "replacement_serial").toUpperCase() || null,
  });
  if (error) return { error: error.message };

  revalidatePath(`/support/tickets/${ticketId}`);
  revalidatePath("/support");
  return { ok: true };
}

/**
 * Reads one product's warranty choice. Field names end in the product's id
 * (warranty_<id>, charge_amount_<id>), so one form can carry several products.
 */
function parseCharge(formData: FormData, itemId: string): { under_warranty: boolean | null; amount: number | null; error?: string } {
  const w = text(formData, `warranty_${itemId}`);
  if (w !== "yes" && w !== "no") return { under_warranty: null, amount: null, error: "Choose whether each unit is under warranty." };
  if (w === "yes") return { under_warranty: true, amount: null };
  const amount = Number(text(formData, `charge_amount_${itemId}`).replace(/[,\s]/g, "").replace(/^rs\.?/i, ""));
  if (!Number.isFinite(amount) || amount <= 0) return { under_warranty: false, amount: null, error: "Enter the amount to charge the customer." };
  return { under_warranty: false, amount: Math.round(amount * 100) / 100 };
}

function revalidateTicket(ticketId: string) {
  revalidatePath(`/support/tickets/${ticketId}`);
  revalidatePath("/support");
  revalidatePath("/manager");
}

/** Approve with a warranty decision (and charge if out of warranty) for every product. */
export async function approveTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const ticketId = text(formData, "ticket_id");
  const itemIds = formData.getAll("item_id").map(String);
  if (!itemIds.length) return { error: "This ticket has no products." };
  // Check every product first, so nothing is saved when one is incomplete.
  const charges = itemIds.map((id) => ({ id, ...parseCharge(formData, id) }));
  const bad = charges.find((c) => c.error);
  if (bad) return { error: bad.error };

  const supabase = await createClient();
  for (const c of charges) {
    const { error: chargeErr } = await supabase.rpc("set_item_charge", {
      p_item_id: c.id,
      p_under_warranty: c.under_warranty,
      p_charge_amount: c.amount,
    });
    if (chargeErr) return { error: chargeErr.message };
  }

  const { error } = await supabase.rpc("transition_ticket", {
    p_ticket_id: ticketId,
    p_to: "APPROVED",
    p_note: text(formData, "note") || null,
  });
  if (error) return { error: error.message };

  revalidateTicket(ticketId);
  return { ok: true };
}

/** Record what happened to each product at the plant: repaired, or replaced with a new unit. */
export async function recordOutcome(_prev: FormState, formData: FormData): Promise<FormState> {
  const ticketId = text(formData, "ticket_id");
  const outcomes = formData.getAll("item_id").map((v) => {
    const id = String(v);
    return {
      item_id: id,
      resolution: text(formData, `resolution_${id}`),
      replacement_serial: text(formData, `replacement_serial_${id}`).toUpperCase(),
    };
  });
  if (!outcomes.length || outcomes.some((o) => o.resolution !== "repair" && o.resolution !== "replace")) {
    return { error: "Choose repaired or replaced for each product." };
  }
  if (outcomes.some((o) => o.resolution === "replace" && !o.replacement_serial)) {
    return { error: "Enter the new unit's serial number for each replaced product." };
  }

  const supabase = await createClient();
  // The database sets the ticket to "Replaced" only when every product was replaced.
  const { error } = await supabase.rpc("transition_ticket", {
    p_ticket_id: ticketId,
    p_to: "REPAIRED",
    p_note: text(formData, "note") || null,
    p_outcomes: outcomes,
  });
  if (error) return { error: error.message };
  revalidateTicket(ticketId);
  return { ok: true };
}

/** Change one product's warranty / charge on an open ticket. */
export async function saveCharge(_prev: FormState, formData: FormData): Promise<FormState> {
  const ticketId = text(formData, "ticket_id");
  const itemId = text(formData, "item_id");
  const charge = parseCharge(formData, itemId);
  if (charge.error) return { error: charge.error };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_item_charge", {
    p_item_id: itemId,
    p_under_warranty: charge.under_warranty,
    p_charge_amount: charge.amount,
  });
  if (error) return { error: error.message };
  revalidateTicket(ticketId);
  return { ok: true, message: "Saved." };
}

/** Mark the customer's payment as received, or undo. */
export async function setPayment(_prev: FormState, formData: FormData): Promise<FormState> {
  const ticketId = text(formData, "ticket_id");
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ticket_payment", {
    p_ticket_id: ticketId,
    p_received: text(formData, "received") === "true",
  });
  if (error) return { error: error.message };
  revalidateTicket(ticketId);
  return { ok: true };
}
