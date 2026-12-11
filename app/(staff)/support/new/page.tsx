import { getMyStores, requireRole } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { getProductTypes } from "@/lib/tickets/queries";
import type { ProductModel } from "@/lib/types";
import { ComplaintForm } from "@/app/rep/new/ComplaintForm";
import { Alert, Card, PageHeader } from "@/components/ui";

/** Area reps (and managers) log a complaint on behalf of a store. */
export default async function NewStaffTicket() {
  const me = await requireRole(["area_rep", "manager"]);
  // A store an area rep adds from this form is assigned to them (see quickCreateStore).
  const canAddStore = can(me, "stores.add");
  const stores = await getMyStores();
  const supabase = await createClient();
  const [{ data }, types] = await Promise.all([
    supabase.from("product_models").select("*").eq("active", true).order("model_code"),
    getProductTypes(),
  ]);

  return (
    <div className="max-w-xl">
      <PageHeader title="New ticket" subtitle="Log a faulty product reported by one of your stores." />
      {stores.length === 0 && !canAddStore ? (
        <Alert tone="info">No stores are assigned to you yet. Ask a manager to assign your stores.</Alert>
      ) : (
        <Card className="p-5">
          <ComplaintForm
            products={(data ?? []) as ProductModel[]}
            stores={stores}
            cancelHref="/support"
            canAddStore={canAddStore}
            canAddProduct={can(me, "products.add")}
            canAddType={can(me, "products.add_type")}
            types={types}
          />
        </Card>
      )}
    </div>
  );
}
