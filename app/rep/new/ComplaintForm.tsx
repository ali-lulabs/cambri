"use client";

import { useActionState, useRef, useState } from "react";
import { createTicket, updateTicket } from "@/app/actions/tickets";
import { Plus, Trash2 } from "lucide-react";
import { Alert, Field, Input, LinkButton, Textarea, cn } from "@/components/ui";
import { QuickAddProduct, QuickAddStore } from "@/components/QuickAdd";
import { SearchSelect, type SelectOption } from "@/components/SearchSelect";
import { SubmitButton } from "@/components/SubmitButton";
import { DEFAULT_PRODUCT_TYPES, MAX_TICKET_ITEMS } from "@/lib/tickets/status";
import type { ProductModel, ProductType, Store } from "@/lib/types";

/** One product line. `id` is set for a product already saved on the ticket being edited. */
type Item = { key: number; id?: string; productId: string; serial: string; quantity: string; issue: string };
const blankItem = (key: number): Item => ({ key, productId: "", serial: "", quantity: "1", issue: "" });

/** A saved ticket to edit, in the form's own shape. */
export type EditableTicket = {
  id: string;
  storeManagerName: string;
  items: { id: string; productId: string; serial: string; quantity: number; issue: string; decided: boolean }[];
};

export function ComplaintForm({
  products,
  stores,
  cancelHref = "/rep",
  canAddStore = false,
  canAddProduct = false,
  canAddType = false,
  types = DEFAULT_PRODUCT_TYPES,
  ticket,
}: {
  products: ProductModel[];
  /** Area reps and managers choose the store; store reps log for their own. */
  stores?: Pick<Store, "id" | "name" | "city">[];
  cancelHref?: string;
  /** Show "Add a new store / product" in the pickers (the user has the permission). */
  canAddStore?: boolean;
  canAddProduct?: boolean;
  /** Let the user create a new product type while adding a product. */
  canAddType?: boolean;
  types?: ProductType[];
  /** Edit this ticket instead of logging a new one. */
  ticket?: EditableTicket;
}) {
  const [state, action] = useActionState(ticket ? updateTicket : createTicket, undefined);
  const [storeId, setStoreId] = useState(stores?.length === 1 ? stores[0].id : "");
  // One entry per product on the ticket. Kept in state so nothing typed is lost if saving fails.
  const [items, setItems] = useState<Item[]>(() =>
    ticket?.items.length
      ? ticket.items.map((it, i) => ({
          key: i,
          id: it.id,
          productId: it.productId,
          serial: it.serial,
          quantity: String(it.quantity),
          issue: it.issue,
        }))
      : [blankItem(0)],
  );
  const nextKey = useRef(ticket?.items.length || 1);
  const setItem = (key: number, patch: Partial<Item>) => setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  const addItem = () => {
    const key = nextKey.current++;
    setItems((list) => (list.length < MAX_TICKET_ITEMS ? [...list, blankItem(key)] : list));
  };
  const removeItem = (key: number) => {
    setItems((list) => (list.length > 1 ? list.filter((it) => it.key !== key) : list));
    setAdding((a) => (a?.kind === "product" && a.itemKey === key ? null : a));
  };
  // Saved products that already have a warranty decision: removing them drops that decision.
  const decided = new Set(ticket?.items.filter((i) => i.decided).map((i) => i.id));
  const removedDecided = (ticket?.items ?? []).filter((i) => i.decided && !items.some((it) => it.id === i.id)).length;
  // Items added from this form, shown before the page data catches up.
  const [addedStores, setAddedStores] = useState<SelectOption[]>([]);
  const [addedProducts, setAddedProducts] = useState<SelectOption[]>([]);
  const [addedTypes, setAddedTypes] = useState<ProductType[]>([]);
  const allTypes = [...types, ...addedTypes.filter((a) => !types.some((t) => t.key === a.key))];
  // Which "add new" panel is open, with the text typed in the search box.
  const [adding, setAdding] = useState<{ kind: "store"; typed: string } | { kind: "product"; typed: string; itemKey: number } | null>(null);

  const merge = (base: SelectOption[], added: SelectOption[]) => [...base, ...added.filter((a) => !base.some((b) => b.value === a.value))];
  const storeOptions = merge(
    (stores ?? []).map((s) => ({ value: s.id, label: `${s.name} · ${s.city}` })),
    addedStores,
  );
  // Grouped by type, in the same order as the type list.
  const productOptions = merge(
    allTypes.flatMap((t) =>
      products.filter((p) => p.category === t.key).map((p) => ({ value: p.id, label: `${p.model_code} · ${p.name}`, group: t.label + "s" })),
    ),
    addedProducts,
  );
  const units = items.reduce((sum, it) => sum + (Number(it.quantity) > 0 ? Math.floor(Number(it.quantity)) : 0), 0);

  return (
    <form action={action} className="space-y-5">
      {state?.error && <Alert>{state.error}</Alert>}
      {ticket && <input type="hidden" name="ticket_id" value={ticket.id} />}

      {stores && !ticket && (
        <Field label="Store" htmlFor="store_id" hint={canAddStore ? "Type to search. Not in the list? Use the + button to add it." : "Type to search."}>
          <SearchSelect
            id="store_id"
            name="store_id"
            required
            placeholder="Search or choose a store…"
            options={storeOptions}
            value={storeId}
            onChange={setStoreId}
            createLabel="a new store"
            onCreate={canAddStore ? (typed) => setAdding({ kind: "store", typed }) : undefined}
          />
          {adding?.kind === "store" && (
            <QuickAddStore
              initialName={adding.typed}
              onCancel={() => setAdding(null)}
              onCreated={(o) => {
                setAddedStores((a) => [...a, o]);
                setStoreId(o.value);
                setAdding(null);
              }}
            />
          )}
        </Field>
      )}

      <div className="space-y-4">
        {items.map((item, i) => (
          <fieldset key={item.key} className={cn("space-y-5", items.length > 1 && "rounded-xl bg-slate-50 p-4 ring-1 ring-inset ring-slate-200")}>
            <input type="hidden" name="item_id" value={item.id ?? ""} />
            {items.length > 1 && (
              <div className="flex items-center justify-between gap-3">
                <legend className="float-left text-sm font-semibold text-slate-900">
                  Product {i + 1}
                  {ticket && !item.id && <span className="ml-2 text-xs font-medium text-brand-700">New</span>}
                </legend>
                <button
                  type="button"
                  onClick={() => removeItem(item.key)}
                  aria-label={`Remove product ${i + 1}`}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-sm font-medium text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="size-4" aria-hidden /> Remove
                </button>
              </div>
            )}

            <Field
              label="Product model"
              htmlFor={`product_model_id_${item.key}`}
              hint={canAddProduct ? "Type to search. Not in the list? Use the + button to add it." : "Type a model code or name to search."}
            >
              <SearchSelect
                id={`product_model_id_${item.key}`}
                name="product_model_id"
                required
                placeholder="Search or choose a model…"
                options={productOptions}
                value={item.productId}
                onChange={(v) => setItem(item.key, { productId: v })}
                createLabel="a new product model"
                onCreate={canAddProduct ? (typed) => setAdding({ kind: "product", typed, itemKey: item.key }) : undefined}
              />
              {adding?.kind === "product" && adding.itemKey === item.key && (
                <QuickAddProduct
                  initialName={adding.typed}
                  types={allTypes}
                  canAddType={canAddType}
                  onTypeCreated={(t) => setAddedTypes((a) => [...a, t])}
                  onCancel={() => setAdding(null)}
                  onCreated={(o) => {
                    setAddedProducts((a) => [...a, o]);
                    setItem(item.key, { productId: o.value });
                    setAdding(null);
                  }}
                />
              )}
            </Field>

            <div className="grid grid-cols-[1fr_6.5rem] gap-3">
              <Field label="Serial number" htmlFor={`serial_no_${item.key}`} hint="Printed on the label under or behind the unit.">
                <Input
                  id={`serial_no_${item.key}`}
                  name="serial_no"
                  required
                  autoCapitalize="characters"
                  autoComplete="off"
                  placeholder="e.g. MW-25G-240137"
                  className="font-mono uppercase"
                  value={item.serial}
                  onChange={(e) => setItem(item.key, { serial: e.target.value })}
                />
              </Field>
              <Field label="Quantity" htmlFor={`quantity_${item.key}`} hint="Units">
                <Input
                  id={`quantity_${item.key}`}
                  name="quantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={999}
                  step={1}
                  required
                  className="tabular-nums"
                  value={item.quantity}
                  onChange={(e) => setItem(item.key, { quantity: e.target.value })}
                />
              </Field>
            </div>

            <Field label="What's wrong with it?" htmlFor={`issue_description_${item.key}`}>
              <Textarea
                id={`issue_description_${item.key}`}
                name="issue_description"
                required
                rows={items.length > 1 ? 3 : 4}
                placeholder="Describe the fault as reported by the customer or store."
                value={item.issue}
                onChange={(e) => setItem(item.key, { issue: e.target.value })}
              />
            </Field>
            {item.id && decided.has(item.id) && (
              <p className="text-xs text-slate-500">Its warranty decision and charge per unit stay as they are.</p>
            )}
          </fieldset>
        ))}

        {items.length < MAX_TICKET_ITEMS && (
          <button
            type="button"
            onClick={addItem}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm font-medium text-brand-700 hover:border-brand-400 hover:bg-brand-50"
          >
            <Plus className="size-4" aria-hidden /> Add another product
          </button>
        )}
        {(items.length > 1 || units > 1) && (
          <p className="text-xs text-slate-500">
            {items.length} product{items.length === 1 ? "" : "s"}, {units} unit{units === 1 ? "" : "s"} on this ticket. They are picked up and
            returned together; each product line gets its own warranty decision and result.
          </p>
        )}
        {removedDecided > 0 && (
          <Alert tone="info">
            You removed {removedDecided === 1 ? "a product that has" : `${removedDecided} products that have`} a warranty decision. Its
            charge is taken off the ticket when you save.
          </Alert>
        )}
      </div>

      <Field label="Reported by (store manager)" htmlFor="store_manager_name">
        <Input
          id="store_manager_name"
          name="store_manager_name"
          required
          autoComplete="off"
          placeholder="Full name"
          defaultValue={ticket?.storeManagerName}
        />
      </Field>

      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
        <LinkButton href={cancelHref} variant="secondary" size="lg">
          Cancel
        </LinkButton>
        <SubmitButton size="lg" pendingText={ticket ? "Saving…" : "Submitting…"}>
          {ticket ? "Save changes" : "Submit complaint"}
        </SubmitButton>
      </div>
    </form>
  );
}
