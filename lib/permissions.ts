import type { Permission, Profile } from "@/lib/types";

/**
 * Extra rights a manager can hand to another user, one by one.
 * Mirrors has_perm() and the check constraint on profiles.permissions (migrations 0005, 0006, 0008, 0009, 0010).
 */
export const PERMISSIONS: { key: Permission; group: "Tickets" | "Stores" | "Products"; label: string; description: string }[] = [
  {
    key: "tickets.review",
    group: "Tickets",
    label: "Review tickets",
    description: "Can approve or reject tickets of every store and set warranty charges. For support and area reps.",
  },
  {
    key: "tickets.edit",
    group: "Tickets",
    label: "Edit tickets",
    description: "Can change the products, quantities and details of any ticket they can see, at any time.",
  },
  {
    key: "tickets.reopen",
    group: "Tickets",
    label: "Reopen tickets",
    description: "Can send a rejected or delivered ticket back for review, with a reason.",
  },
  { key: "stores.add", group: "Stores", label: "Add stores", description: "Can add new stores." },
  { key: "stores.delete", group: "Stores", label: "Delete stores", description: "Can remove stores that have no tickets or users." },
  {
    key: "stores.assign_area_rep",
    group: "Stores",
    label: "Assign area reps",
    description: "Can choose which area rep reviews a store's tickets.",
  },
  { key: "products.add", group: "Products", label: "Add products", description: "Can add new product models." },
  {
    key: "products.toggle",
    group: "Products",
    label: "Activate / deactivate products",
    description: "Can mark product models active or inactive.",
  },
  {
    key: "products.add_type",
    group: "Products",
    label: "Add product types",
    description: "Can add new product types, such as Fan or Blender.",
  },
];

export const PERMISSION_GROUPS = ["Tickets", "Stores", "Products"] as const;
export const PERMISSION_LABEL = Object.fromEntries(PERMISSIONS.map((p) => [p.key, p.label])) as Record<Permission, string>;

const KEYS = new Set<string>(PERMISSIONS.map((p) => p.key));
/** Keeps only real permission keys (form input can't be trusted). */
export const cleanPermissions = (values: unknown[]): Permission[] =>
  [...new Set(values.map(String))].filter((v) => KEYS.has(v)) as Permission[];

type Who = Pick<Profile, "role" | "permissions">;

/** Managers can do everything; everyone else needs the permission. */
export const can = (p: Who, key: Permission) => p.role === "manager" || (p.permissions ?? []).includes(key);

/**
 * May review tickets of every store: managers, and support or area reps who were given the permission.
 * Store reps never review. Mirrors can_review_store() (migration 0008); an area rep also reviews
 * the stores assigned to them, which the caller checks per store.
 */
export const canReviewAllStores = (p: Who) =>
  p.role === "manager" || ((p.role === "support" || p.role === "area_rep") && (p.permissions ?? []).includes("tickets.review"));

const canAny = (p: Who, prefix: "stores." | "products.") =>
  p.role === "manager" || (p.permissions ?? []).some((k) => k.startsWith(prefix));

/** Admin tabs this user may open, in display order. Empty = no admin access. */
export function adminTabsFor(p: Who): { href: string; label: string }[] {
  const manager = p.role === "manager";
  return [
    canAny(p, "stores.") && { href: "/admin/stores", label: "Stores" },
    canAny(p, "products.") && { href: "/admin/products", label: "Products" },
    manager && { href: "/admin/dispatchers", label: "Dispatchers" },
    manager && { href: "/admin/users", label: "Users" },
  ].filter((t) => !!t);
}

/** Menu label for the admin area, or null when the user has no admin access. */
export const adminLabelFor = (p: Who) =>
  p.role === "manager" ? "Admin" : adminTabsFor(p).length ? "Stores & products" : null;
