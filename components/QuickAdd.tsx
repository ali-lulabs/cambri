"use client";

import { useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { quickCreateProduct, quickCreateStore, type QuickCreateResult } from "@/app/actions/admin";
import type { ProductType } from "@/lib/types";
import type { SelectOption } from "./SearchSelect";
import { Button, Input, Select } from "./ui";

/**
 * Small "add new" panels shown under a SearchSelect on the new-ticket form.
 * They sit inside the ticket <form>, so they use plain fields without `name`
 * and a normal button instead of a nested form.
 */
function Panel({
  title,
  children,
  error,
  pending,
  saveLabel,
  onSave,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  error: string | null;
  pending: boolean;
  saveLabel: string;
  onSave: () => void;
  onCancel: () => void;
}) {
  // Enter saves the new item instead of submitting the whole ticket.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
      e.preventDefault();
      if (!pending) onSave();
    }
  };
  return (
    <div role="group" aria-label={title} onKeyDown={onKeyDown} className="mt-2 space-y-2.5 rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
      <p className="text-sm font-medium text-slate-800">{title}</p>
      {children}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={onSave}>
          {pending ? "Adding…" : saveLabel}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function useQuickCreate(onCreated: (o: SelectOption) => void) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (create: () => Promise<QuickCreateResult>, group?: string) =>
    start(async () => {
      setError(null);
      try {
        const res = await create();
        if ("error" in res) setError(res.error);
        else onCreated({ value: res.id, label: res.label, group });
      } catch {
        setError("Could not save. Check your connection and try again.");
      }
    });
  return { pending, error, run };
}

export function QuickAddStore({
  initialName,
  onCreated,
  onCancel,
}: {
  initialName: string;
  onCreated: (o: SelectOption) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [retailer, setRetailer] = useState("");
  const [city, setCity] = useState("");
  const { pending, error, run } = useQuickCreate(onCreated);
  return (
    <Panel
      title="Add a new store"
      error={error}
      pending={pending}
      saveLabel="Add store"
      onSave={() => run(() => quickCreateStore({ name, retailer, city }))}
      onCancel={onCancel}
    >
      <Input aria-label="Store name" placeholder="Store name, e.g. HomeMax Gulberg" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Input aria-label="Retailer" placeholder="Retailer" value={retailer} onChange={(e) => setRetailer(e.target.value)} />
        <Input aria-label="City" placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
      </div>
    </Panel>
  );
}

const NEW_TYPE = "__new__";

export function QuickAddProduct({
  initialName,
  types,
  canAddType = false,
  onTypeCreated,
  onCreated,
  onCancel,
}: {
  initialName: string;
  types: ProductType[];
  /** Offer "Add a new type…" in the type list (the user has the permission). */
  canAddType?: boolean;
  onTypeCreated?: (t: ProductType) => void;
  onCreated: (o: SelectOption) => void;
  onCancel: () => void;
}) {
  const [category, setCategory] = useState(types[0]?.key ?? "");
  const [newType, setNewType] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState(initialName);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const addingType = category === NEW_TYPE;

  const save = () =>
    start(async () => {
      setError(null);
      try {
        const res = await quickCreateProduct({
          category: addingType ? "" : category,
          new_type: addingType ? newType : undefined,
          model_code: code,
          name,
        });
        if ("error" in res) return setError(res.error);
        if (res.type) onTypeCreated?.(res.type);
        const label = res.type?.label ?? types.find((t) => t.key === category)?.label ?? "Other";
        onCreated({ value: res.id, label: res.label, group: label + "s" });
      } catch {
        setError("Could not save. Check your connection and try again.");
      }
    });
  return (
    <Panel
      title="Add a new product model"
      error={error}
      pending={pending}
      saveLabel="Add model"
      onSave={save}
      onCancel={onCancel}
    >
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Select aria-label="Type" value={category} onChange={(e) => setCategory(e.target.value)}>
          {types.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
          {canAddType && <option value={NEW_TYPE}>+ Add a new type…</option>}
        </Select>
        <Input
          aria-label="Model code"
          placeholder="Model code, e.g. CF-48"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="font-mono uppercase"
          autoFocus
        />
      </div>
      {addingType && (
        <Input aria-label="New type name" placeholder="New type name, e.g. Air Cooler" maxLength={40} value={newType} onChange={(e) => setNewType(e.target.value)} />
      )}
      <Input aria-label="Product name" placeholder='Name, e.g. Ceiling Fan 48"' value={name} onChange={(e) => setName(e.target.value)} />
    </Panel>
  );
}
