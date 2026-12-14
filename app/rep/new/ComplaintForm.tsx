"use client";

import { useActionState, useRef, useState } from "react";
import { createTicket } from "@/app/actions/tickets";
import { Plus, Trash2 } from "lucide-react";
import { Alert, Field, Input, LinkButton, Textarea, cn } from "@/components/ui";
import { QuickAddProduct, QuickAddStore } from "@/components/QuickAdd";
import { SearchSelect, type SelectOption } from "@/components/SearchSelect";
import { SubmitButton } from "@/components/SubmitButton";
import { DEFAULT_PRODUCT_TYPES, MAX_TICKET_ITEMS } from "@/lib/tickets/status";
import type { ProductModel, ProductType, Store } from "@/lib/types";

type Item = { key: number; productId: string; serial: string; issue: string };
const blankItem = (key: number): Item => ({ key, productId: "", serial: "", issue: "" });

export function ComplaintForm({
  products,
  stores,
  cancelHref = "/rep",
  canAddStore = false,
  canAddProduct = false,
  canAddType = false,
  types = DEFAULT_PRODUCT_TYPES,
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
}) {
  const [state, action] = useActionState(createTicket, undefined);
  const [storeId, setStoreId] = useState(stores?.length === 1 ? stores[0].id : "");
  // One entry per product on the ticket. Kept in state so nothing typed is lost if saving fails.
  const [items, setItems] = useState<Item[]>([blankItem(0)]);
  const nextKey = useRef(1);
  const setItem = (key: number, patch: Partial<Item>) => setItems((list) => list.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  const addItem = () => {
    const key = nextKey.current++;
    setItems((list) => (list.length < MAX_TICKET_ITEMS ? [...list, blankItem(key)] : list));
  };
  const removeItem = (key: number) => {
    setItems((list) => (list.length > 1 ? list.filter((it) => it.key !== key) : list));
    setAdding((a) => (a?.kind === "product" && a.itemKey === key ? null : a));
  };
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

  return (
    <form action={action} className="space-y-5">
      {state?.error && <Alert>{state.error}</Alert>}

      {stores && (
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
            {items.length > 1 && (
              <div className="flex items-center justify-between gap-3">
                <legend className="float-left text-sm font-semibold text-slate-900">Product {i + 1}</legend>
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
        {items.length > 1 && (
          <p className="text-xs text-slate-500">
            {items.length} products on this ticket. They are picked up and returned together; each gets its own warranty decision and result.
          </p>
        )}
      </div>

      <Field label="Reported by (store manager)" htmlFor="store_manager_name">
        <Input id="store_manager_name" name="store_manager_name" required autoComplete="off" placeholder="Full name" />
      </Field>

      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
        <LinkButton href={cancelHref} variant="secondary" size="lg">
          Cancel
        </LinkButton>
        <SubmitButton size="lg" pendingText="Submitting…">
          Submit complaint
        </SubmitButton>
      </div>
    </form>
  );
}
