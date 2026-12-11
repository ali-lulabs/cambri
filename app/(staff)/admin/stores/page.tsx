import { createClient } from "@/lib/supabase/server";
import { assignAreaRep, createStore, deleteStore } from "@/app/actions/admin";
import { requireAdminTab } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { InlineSelectForm } from "@/components/InlineSelectForm";
import type { Store } from "@/lib/types";
import { ActionForm } from "@/components/ActionForm";
import { AdminTable, Td } from "@/components/AdminTable";
import { DeleteButton } from "@/components/DeleteButton";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, CardHeader, Field, Input, cn } from "@/components/ui";

export default async function StoresAdmin() {
  const me = await requireAdminTab("/admin/stores");
  // Each control shows only with its own permission; the database enforces the same rules.
  const canAdd = can(me, "stores.add");
  const canDelete = can(me, "stores.delete");
  const canAssign = can(me, "stores.assign_area_rep");

  const supabase = await createClient();
  const [{ data }, { data: ticketCounts }, { data: areaReps }] = await Promise.all([
    supabase.from("stores").select("*").order("retailer").order("name"),
    supabase.rpc("store_ticket_counts"),
    supabase.from("profiles").select("id, full_name").eq("role", "area_rep").order("full_name"),
  ]);
  const repOptions = [
    { value: "", label: "None (managers review)" },
    ...(areaReps ?? []).map((r) => ({ value: r.id, label: r.full_name })),
  ];
  const repName = new Map((areaReps ?? []).map((r) => [r.id, r.full_name]));
  const stores = (data ?? []) as Store[];
  const counts = new Map<string, number>(
    ((ticketCounts ?? []) as { store_id: string; ticket_count: number }[]).map((c) => [c.store_id, Number(c.ticket_count)]),
  );

  return (
    <div className={cn("grid gap-6", canAdd && "xl:grid-cols-[1fr_20rem]")}>
      <AdminTable head={["Store", "Location", "Area rep", "Store manager", "Tickets", ""]}>
        {stores.map((s) => (
          <tr key={s.id}>
            <Td>
              <p className="font-medium text-slate-900">{s.name}</p>
              <p className="text-xs text-slate-500">{s.retailer}</p>
            </Td>
            <Td>
              {s.city}
              {s.address && <p className="text-xs text-slate-500">{s.address}</p>}
            </Td>
            <Td>
              {canAssign ? (
                <InlineSelectForm
                  action={assignAreaRep}
                  hidden={{ id: s.id }}
                  name="area_rep_id"
                  label={`Area rep for ${s.name}`}
                  options={repOptions}
                  defaultValue={s.area_rep_id ?? ""}
                />
              ) : s.area_rep_id ? (
                (repName.get(s.area_rep_id) ?? "—")
              ) : (
                <span className="text-slate-500">None (managers review)</span>
              )}
            </Td>
            <Td className="text-slate-600">{s.manager_contact ?? "—"}</Td>
            <Td className="tabular-nums">{counts.get(s.id) ?? 0}</Td>
            <Td>{canDelete && <DeleteButton action={deleteStore} id={s.id} confirmText={`Remove ${s.name}?`} />}</Td>
          </tr>
        ))}
      </AdminTable>

      {canAdd && (
        <Card className="self-start">
          <CardHeader title="Add store" />
          <ActionForm action={createStore} className="space-y-3 p-5">
            <Field label="Store name" htmlFor="name">
              <Input id="name" name="name" required placeholder="e.g. HomeMax Gulberg" />
            </Field>
            <Field label="Retailer" htmlFor="retailer">
              <Input id="retailer" name="retailer" required />
            </Field>
            <Field label="City" htmlFor="city">
              <Input id="city" name="city" required />
            </Field>
            <Field label="Address" htmlFor="address">
              <Input id="address" name="address" />
            </Field>
            <Field label="Store manager contact" htmlFor="manager_contact">
              <Input id="manager_contact" name="manager_contact" placeholder="Name · phone" />
            </Field>
            <SubmitButton className="w-full">Add store</SubmitButton>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}
