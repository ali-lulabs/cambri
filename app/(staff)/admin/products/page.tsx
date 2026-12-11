import { createClient } from "@/lib/supabase/server";
import { createProduct, createProductType } from "@/app/actions/admin";
import { requireAdminTab } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getProductTypes } from "@/lib/tickets/queries";
import { typeLabel } from "@/lib/tickets/status";
import type { ProductModel } from "@/lib/types";
import { ActionForm } from "@/components/ActionForm";
import { ActiveToggle } from "@/components/ActiveToggle";
import { AdminTable, Td } from "@/components/AdminTable";
import { SubmitButton } from "@/components/SubmitButton";
import { Card, CardHeader, Field, Input, Select, cn } from "@/components/ui";

export default async function ProductsAdmin() {
  const me = await requireAdminTab("/admin/products");
  const canAdd = can(me, "products.add");
  const canToggle = can(me, "products.toggle");
  const canAddType = can(me, "products.add_type");

  const supabase = await createClient();
  const [{ data }, types] = await Promise.all([
    supabase.from("product_models").select("*").order("category").order("model_code"),
    getProductTypes(),
  ]);
  const products = (data ?? []) as ProductModel[];

  return (
    <div className={cn("grid gap-6", (canAdd || canAddType) && "xl:grid-cols-[1fr_20rem]")}>
      <AdminTable head={["Model code", "Name", "Type", "Status"]}>
        {products.map((p) => (
          <tr key={p.id}>
            <Td className="font-mono font-medium">{p.model_code}</Td>
            <Td>{p.name}</Td>
            <Td>{typeLabel(p.category, types)}</Td>
            <Td>
              <ActiveToggle kind="products" id={p.id} active={p.active} readOnly={!canToggle} />
            </Td>
          </tr>
        ))}
      </AdminTable>

      {(canAdd || canAddType) && (
        <div className="space-y-6 self-start">
      {canAdd && (
        <Card>
          <CardHeader title="Add product model" subtitle="Inactive models are hidden from the complaint form." />
          <ActionForm action={createProduct} className="space-y-3 p-5">
            <Field label="Type" htmlFor="category">
              <Select id="category" name="category" required defaultValue={types[0]?.key}>
                {types.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Model code" htmlFor="model_code">
              <Input id="model_code" name="model_code" required className="font-mono uppercase" placeholder="e.g. CF-48" />
            </Field>
            <Field label="Name" htmlFor="pname">
              <Input id="pname" name="name" required placeholder="e.g. Ceiling Fan 48&quot;" />
            </Field>
            <SubmitButton className="w-full">Add model</SubmitButton>
          </ActionForm>
        </Card>
      )}
      {canAddType && (
        <Card>
          <CardHeader title="Add product type" subtitle={`Current types: ${types.map((t) => t.label).join(", ")}.`} />
          <ActionForm action={createProductType} className="space-y-3 p-5">
            <Field label="Type name" htmlFor="type_label" hint="One item, e.g. Air Cooler (not Air Coolers).">
              <Input id="type_label" name="label" required maxLength={40} placeholder="e.g. Air Cooler" />
            </Field>
            <SubmitButton className="w-full">Add type</SubmitButton>
          </ActionForm>
        </Card>
      )}
        </div>
      )}
    </div>
  );
}
