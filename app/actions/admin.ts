"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProfile } from "@/lib/auth";
import { can, cleanPermissions } from "@/lib/permissions";
import type { Permission } from "@/lib/types";
import type { FormState } from "./auth";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

async function assertManager() {
  const p = await getProfile();
  if (!p || p.role !== "manager") throw new Error("Managers only");
}

/** Managers, or a user a manager gave this permission to. The database checks it again. */
async function assertCan(key: Permission) {
  const p = await getProfile();
  if (!p || !can(p, key)) throw new Error("You don't have permission to do this");
}

/** Adds a product type; the key is made from the name ("Air Cooler" -> "air_cooler"). */
async function insertProductType(name: string): Promise<{ error: string } | { key: string; label: string }> {
  const label = name.trim().replace(/\s+/g, " ");
  const key = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!label || !key) return { error: "Enter a name for the type, using letters or numbers." };
  if (label.length > 40) return { error: "Keep the type name under 40 characters." };
  const { error } = await (await createClient()).from("product_types").insert({ key, label });
  if (error) return { error: error.message.includes("duplicate key") ? `"${label}" already exists.` : friendly(error.message) };
  return { key, label };
}

function friendly(message: string) {
  if (message.includes("violates foreign key")) return "This is used by existing tickets or users, so it can't be deleted.";
  if (message.includes("duplicate key")) return "That already exists.";
  return message;
}

export async function createStore(_prev: FormState, f: FormData): Promise<FormState> {
  await assertCan("stores.add");
  const row = {
    name: text(f, "name"),
    retailer: text(f, "retailer"),
    city: text(f, "city"),
    address: text(f, "address") || null,
    manager_contact: text(f, "manager_contact") || null,
  };
  if (!row.name || !row.retailer || !row.city) return { error: "Name, retailer and city are required." };
  const { error } = await (await createClient()).from("stores").insert(row);
  if (error) return { error: friendly(error.message) };
  revalidatePath("/admin/stores");
  return { ok: true, message: `Added ${row.name}.` };
}

export async function createProduct(_prev: FormState, f: FormData): Promise<FormState> {
  await assertCan("products.add");
  const row = { category: text(f, "category"), model_code: text(f, "model_code").toUpperCase(), name: text(f, "name") };
  if (!row.category || !row.model_code || !row.name) return { error: "All fields are required." };
  const { error } = await (await createClient()).from("product_models").insert(row);
  if (error) return { error: friendly(error.message) };
  revalidatePath("/admin/products");
  return { ok: true, message: `Added ${row.model_code}.` };
}

export async function createProductType(_prev: FormState, f: FormData): Promise<FormState> {
  await assertCan("products.add_type");
  const res = await insertProductType(text(f, "label"));
  if ("error" in res) return { error: res.error };
  revalidatePath("/admin/products");
  return { ok: true, message: `Added the type ${res.label}.` };
}

export async function createDispatcher(_prev: FormState, f: FormData): Promise<FormState> {
  await assertManager();
  const row = { name: text(f, "name"), phone: text(f, "phone") || null, vehicle: text(f, "vehicle") || null };
  if (!row.name) return { error: "Name is required." };
  const { error } = await (await createClient()).from("dispatchers").insert(row);
  if (error) return { error: friendly(error.message) };
  revalidatePath("/admin/dispatchers");
  return { ok: true, message: `Added ${row.name}.` };
}

const TOGGLE_TABLES = { products: "product_models", dispatchers: "dispatchers" } as const;

export async function toggleActive(f: FormData) {
  const kind = text(f, "kind") as keyof typeof TOGGLE_TABLES;
  const table = TOGGLE_TABLES[kind];
  if (!table) return;
  if (kind === "products") await assertCan("products.toggle");
  else await assertManager();
  await (await createClient())
    .from(table)
    .update({ active: text(f, "active") !== "true" })
    .eq("id", text(f, "id"));
  revalidatePath(`/admin/${kind}`);
}

export async function deleteStore(_prev: FormState, f: FormData): Promise<FormState> {
  await assertCan("stores.delete");
  const { error } = await (await createClient()).from("stores").delete().eq("id", text(f, "id"));
  if (error) return { error: friendly(error.message) };
  revalidatePath("/admin/stores");
  return { ok: true };
}

export async function createUser(_prev: FormState, f: FormData): Promise<FormState> {
  await assertManager();
  const email = text(f, "email").toLowerCase();
  const full_name = text(f, "full_name");
  const password = text(f, "password");
  const role = text(f, "role");
  const store_id = text(f, "store_id") || null;
  // Managers already have every permission, so nothing is stored for them.
  const permissions = role === "manager" ? [] : cleanPermissions(f.getAll("permissions"));
  if (role === "rep" && permissions.includes("tickets.review")) return { error: REP_CANNOT_REVIEW };

  if (!email || !full_name || !password || !role) return { error: "All fields are required." };
  if (!["rep", "area_rep", "support", "manager"].includes(role)) return { error: "Choose a valid role." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (role === "rep" && !store_id) return { error: "Store reps need a store." };

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) return { error: friendly(error?.message ?? "Could not create user.") };

  const { error: pErr } = await admin.from("profiles").insert({
    id: data.user.id,
    email,
    full_name,
    role,
    store_id: role === "rep" ? store_id : null,
    permissions,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { error: friendly(pErr.message) };
  }
  revalidatePath("/admin/users");
  return { ok: true, message: `Created ${email}.` };
}

export async function deleteUser(_prev: FormState, f: FormData): Promise<FormState> {
  await assertManager();
  const me = await getProfile();
  const id = text(f, "id");
  if (id === me?.id) return { error: "You can't remove your own account." };
  const admin = createAdminClient();
  // Keep the profile if it appears on tickets (audit history), just block sign-in.
  const { error } = await admin.from("profiles").delete().eq("id", id);
  if (error) {
    const { error: banErr } = await admin.auth.admin.updateUserById(id, { ban_duration: "876000h" });
    if (banErr) return { error: banErr.message };
    revalidatePath("/admin/users");
    return { ok: true, message: "User has ticket history, so their access was disabled instead of deleted." };
  }
  await admin.auth.admin.deleteUser(id);
  revalidatePath("/admin/users");
  return { ok: true };
}

/** Move a store rep to another store. */
export async function moveRep(_prev: FormState, f: FormData): Promise<FormState> {
  await assertManager();
  const id = text(f, "id");
  const store_id = text(f, "store_id");
  if (!store_id) return { error: "Choose a store." };
  const { data, error } = await createAdminClient()
    .from("profiles")
    .update({ store_id })
    .eq("id", id)
    .eq("role", "rep")
    .select("id");
  if (error) return { error: friendly(error.message) };
  if (!data?.length) return { error: "Only store reps can be moved." };
  revalidatePath("/admin/users");
  return { ok: true };
}

/** Assign (or clear) the area rep who reviews a store's tickets. */
export async function assignAreaRep(_prev: FormState, f: FormData): Promise<FormState> {
  await assertCan("stores.assign_area_rep");
  const { error } = await (await createClient())
    .from("stores")
    .update({ area_rep_id: text(f, "area_rep_id") || null })
    .eq("id", text(f, "id"));
  if (error) return { error: friendly(error.message) };
  revalidatePath("/admin/stores");
  revalidatePath("/admin/users");
  return { ok: true };
}

// A store rep approving their own store's requests would defeat the review. The database ignores it for them too.
const REP_CANNOT_REVIEW = "Store reps can't review tickets. Give this to a support user or an area rep.";

/** Replace the extra admin rights of one user (not a manager: they have them all). */
export async function setUserPermissions(_prev: FormState, f: FormData): Promise<FormState> {
  await assertManager();
  const permissions = cleanPermissions(f.getAll("permissions"));
  const admin = createAdminClient();
  if (permissions.includes("tickets.review")) {
    const { data: user } = await admin.from("profiles").select("role").eq("id", text(f, "id")).maybeSingle();
    if (user?.role === "rep") return { error: REP_CANNOT_REVIEW };
  }
  const { data, error } = await admin
    .from("profiles")
    .update({ permissions })
    .eq("id", text(f, "id"))
    .neq("role", "manager")
    .select("id");
  if (error) return { error: friendly(error.message) };
  if (!data?.length) return { error: "Managers already have full access." };
  revalidatePath("/admin/users");
  return { ok: true, message: "Saved." };
}

export type QuickCreateResult = { error: string } | { id: string; label: string };

/**
 * Add a store from the new-ticket form and return it so it can be selected straight away.
 * An area rep's new store is assigned to them, otherwise they couldn't log a ticket for it.
 * That one self-assignment is done by the server, so "Add stores" alone is enough here.
 */
export async function quickCreateStore(input: { name: string; retailer: string; city: string }): Promise<QuickCreateResult> {
  const p = await getProfile();
  if (!p || !can(p, "stores.add")) return { error: "You don't have permission to add stores." };
  if (p.role === "rep") return { error: "Add stores from the Stores & products page." };
  const row = { name: input.name.trim(), retailer: input.retailer.trim(), city: input.city.trim() };
  if (!row.name || !row.retailer || !row.city) return { error: "Name, retailer and city are required." };
  // The database only lets users with "Assign area reps" set an area rep, so the
  // self-assignment for an area rep goes through the service role (permission checked above).
  const db = p.role === "area_rep" ? createAdminClient() : await createClient();
  const { data, error } = await db
    .from("stores")
    .insert({ ...row, area_rep_id: p.role === "area_rep" ? p.id : null })
    .select("id, name, city")
    .single();
  if (error || !data) return { error: friendly(error?.message ?? "Could not add the store.") };
  revalidatePath("/admin/stores");
  return { id: data.id, label: `${data.name} · ${data.city}` };
}

/** Add a product model from the new-ticket form and return it so it can be selected straight away. */
export async function quickCreateProduct(input: {
  category: string;
  /** Set to add a new product type first and use it (needs "Add product types"). */
  new_type?: string;
  model_code: string;
  name: string;
}): Promise<QuickCreateResult & { type?: { key: string; label: string } }> {
  const p = await getProfile();
  if (!p || !can(p, "products.add")) return { error: "You don't have permission to add products." };
  const row = {
    category: input.category,
    model_code: input.model_code.trim().toUpperCase(),
    name: input.name.trim(),
  };
  const wantsNewType = input.new_type !== undefined;
  if ((!wantsNewType && !row.category) || !row.model_code || !row.name) return { error: "Type, model code and name are required." };
  let type: { key: string; label: string } | undefined;
  if (wantsNewType) {
    if (!can(p, "products.add_type")) return { error: "You don't have permission to add product types." };
    const res = await insertProductType(input.new_type ?? "");
    if ("error" in res) return res;
    type = res;
    row.category = res.key;
  }
  const { data, error } = await (await createClient())
    .from("product_models")
    .insert(row)
    .select("id, model_code, name")
    .single();
  if (error || !data) return { error: friendly(error?.message ?? "Could not add the product.") };
  revalidatePath("/admin/products");
  return { id: data.id, label: `${data.model_code} · ${data.name}`, type };
}
