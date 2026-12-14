import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { statsByModel } from "@/lib/insights/products";
import { getAllModels, getClaims } from "@/lib/insights/queries";
import { getProductTypes } from "@/lib/tickets/queries";
import { typeLabel } from "@/lib/tickets/status";
import { ProductInsightsTable, type InsightRow } from "@/components/ProductInsightsTable";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Product insights" };

/** Every product model with its warranty-claim numbers. Managers only. */
export default async function ProductInsights() {
  await requireRole(["manager"]);
  const [models, claims, types] = await Promise.all([getAllModels(), getClaims(), getProductTypes()]);
  const stats = statsByModel(claims);

  const rows: InsightRow[] = models.map((m) => {
    const s = stats.get(m.id);
    return {
      id: m.id,
      code: m.model_code,
      name: m.name,
      type: typeLabel(m.category, types),
      active: m.active,
      total: s?.total ?? 0,
      last30: s?.last30 ?? 0,
      prev30: s?.prev30 ?? 0,
      last90: s?.last90 ?? 0,
      replaced: s?.replaced ?? 0,
      stores: s?.stores ?? 0,
      lastAt: s?.lastAt ?? null,
      attention: s?.attention ?? [],
    };
  });

  return (
    <>
      <Link href="/manager" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" aria-hidden /> Dashboard
      </Link>
      <PageHeader
        title="Product insights"
        subtitle="How often each model comes back under warranty. Open a product to see its faults, stores and trend."
      />
      <ProductInsightsTable rows={rows} />
      <p className="mt-4 text-xs text-slate-500">
        Counts units approved as under warranty. Paid repairs, rejected requests and requests still waiting for review are not included.
      </p>
    </>
  );
}
