export type Role = "rep" | "area_rep" | "support" | "manager";
/** Single admin actions a manager can give to another user. */
export type Permission =
  | "stores.add"
  | "stores.delete"
  | "stores.assign_area_rep"
  | "products.add"
  | "products.toggle"
  | "products.add_type"
  | "tickets.review"
  | "tickets.edit"
  | "tickets.reopen";
/** Key of a row in product_types (e.g. "fan"). Users with the permission can add more. */
export type ProductCategory = string;
export type ProductType = { key: string; label: string };
export type TicketStatus =
  | "SUBMITTED"
  | "REJECTED"
  | "APPROVED"
  | "PICKUP_SCHEDULED"
  | "PICKED_UP"
  | "RECEIVED_AT_PLANT"
  | "REPAIRED"
  | "REPLACED"
  | "RETURN_SCHEDULED"
  | "DELIVERED";

export type Store = {
  id: string;
  name: string;
  retailer: string;
  city: string;
  address: string | null;
  manager_contact: string | null;
  /** Area rep who reviews this store's tickets (null = managers review). */
  area_rep_id: string | null;
};

export type ProductModel = {
  id: string;
  category: ProductCategory;
  model_code: string;
  name: string;
  active: boolean;
};

export type Dispatcher = {
  id: string;
  name: string;
  phone: string | null;
  vehicle: string | null;
  active: boolean;
};

export type Profile = {
  id: string;
  full_name: string;
  email: string | null;
  role: Role;
  store_id: string | null;
  /** Extra admin rights given by a manager (managers have all of them). */
  permissions: Permission[];
  store: Pick<Store, "name" | "retailer" | "city"> | null;
};

export type Ticket = {
  id: string;
  ticket_no: string;
  store_id: string;
  product_model_id: string;
  serial_no: string;
  issue_description: string;
  store_manager_name: string;
  status: TicketStatus;
  rejection_reason: string | null;
  resolution: "repair" | "replace" | null;
  replacement_serial_no: string | null;
  pickup_dispatcher_id: string | null;
  return_dispatcher_id: string | null;
  verify_token: string;
  created_by: string | null;
  approved_by: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  /** Last time the ticket was reopened (migration 0010). */
  reopened_at?: string | null;
  /** null = not decided yet (before approval). */
  under_warranty: boolean | null;
  /** Rupees to charge the customer when out of warranty. */
  charge_amount: number | null;
  payment_received_at: string | null;
  payment_received_by: string | null;
  /** How many products are on the ticket (see ticket_items). */
  item_count: number;
};

/**
 * One product on a ticket. A ticket has one or more; the ticket's own product, serial,
 * warranty and charge columns summarise them (first product, total charge).
 */
export type TicketItem = {
  id: string;
  ticket_id: string;
  position: number;
  product_model_id: string;
  serial_no: string;
  issue_description: string;
  /** Units of this model on the line; they share one serial number and one decision. */
  quantity: number;
  under_warranty: boolean | null;
  /** Out-of-warranty price for one unit; charge_amount = unit_charge x quantity. */
  unit_charge: number | null;
  charge_amount: number | null;
  resolution: "repair" | "replace" | null;
  replacement_serial_no: string | null;
  product: ProductModel;
};

/** Ticket with related rows, as loaded by getTicket(). */
export type TicketFull = Ticket & {
  store: Store & { area_rep: { full_name: string } | null };
  product: ProductModel;
  /** Every product on the ticket, in the order they were entered. */
  items: TicketItem[];
  pickup: Dispatcher | null;
  ret: Dispatcher | null;
  creator: { full_name: string } | null;
  approver: { full_name: string } | null;
  payer: { full_name: string } | null;
};

export type TicketEvent = {
  id: number;
  ticket_id: string;
  from_status: TicketStatus | null;
  to_status: TicketStatus;
  /** status = workflow step; warranty/payment = charge changes (status unchanged). */
  kind: "status" | "warranty" | "payment" | "edit";
  note: string | null;
  created_at: string;
  actor: { full_name: string; role: Role } | null;
};
