"use client";

import { useActionState, useState } from "react";
import { createTicket } from "@/app/actions/tickets";
import { Alert, Field, Input, LinkButton, Textarea } from "@/components/ui";
import { QuickAddProduct, QuickAddStore } from "@/components/QuickAdd";
import { SearchSelect, type SelectOption } from "@/components/SearchSelect";
import { SubmitButton } from "@/components/SubmitButton";
import { DEFAULT_PRODUCT_TYPES } from "@/lib/tickets/status";
import type { ProductModel, ProductType, Store } from "@/lib/types";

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
  const [productId, setProductId] = useState("");
  // Items added from this form, shown before the page data catches up.
  const [addedStores, setAddedStores] = useState<SelectOption[]>([]);
  const [addedProducts, setAddedProducts] = useState<SelectOption[]>([]);
  const [addedTypes, setAddedTypes] = useState<ProductType[]>([]);
  const allTypes = [...types, ...addedTypes.filter((a) => !types.some((t) => t.key === a.key))];
  // Which "add new" panel is open, with the text typed in the search box.
  const [adding, setAdding] = useState<{ kind: "store" | "product"; typed: string } | null>(null);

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

      <Field
        label="Product model"
        htmlFor="product_model_id"
        hint={canAddProduct ? "Type to search. Not in the list? Use the + button to add it." : "Type a model code or name to search."}
      >
        <SearchSelect
          id="product_model_id"
          name="product_model_id"
          required
          placeholder="Search or choose a model…"
          options={productOptions}
          value={productId}
          onChange={setProductId}
          createLabel="a new product model"
          onCreate={canAddProduct ? (typed) => setAdding({ kind: "product", typed }) : undefined}
        />
        {adding?.kind === "product" && (
          <QuickAddProduct
            initialName={adding.typed}
            types={allTypes}
            canAddType={canAddType}
            onTypeCreated={(t) => setAddedTypes((a) => [...a, t])}
            onCancel={() => setAdding(null)}
            onCreated={(o) => {
              setAddedProducts((a) => [...a, o]);
              setProductId(o.value);
              setAdding(null);
            }}
          />
        )}
      </Field>

      <Field label="Serial number" htmlFor="serial_no" hint="Printed on the label under or behind the unit.">
        <Input
          id="serial_no"
          name="serial_no"
          required
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="e.g. MW-25G-240137"
          className="font-mono uppercase"
        />
      </Field>

      <Field label="What's wrong with it?" htmlFor="issue_description">
        <Textarea
          id="issue_description"
          name="issue_description"
          required
          rows={4}
          placeholder="Describe the fault as reported by the customer or store."
        />
      </Field>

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
