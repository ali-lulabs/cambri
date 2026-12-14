import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { TIME_ZONE, fmtDate } from "@/lib/format";
import { claimsByMonth, claimsByStore, statsByModel } from "@/lib/insights/products";
import { getClaims } from "@/lib/insights/queries";
import { createClient } from "@/lib/supabase/server";
import { getProductTypes } from "@/lib/tickets/queries";
import { typeLabel } from "@/lib/tickets/status";
import type { ProductModel } from "@/lib/types";
import { AttentionBadge } from "@/components/AttentionBadge";
import { BarList } from "@/components/BarList";
import { ClaimList } from "@/components/ClaimList";
import { StatTile } from "@/components/StatTile";
import { Card, CardHeader, EmptyState } from "@/components/ui";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Warranty-claim insights for one product model. Managers only. */
export default async function ProductInsight({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["manager"]);
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const supabase = await createClient();
  const [{ data: model }, claims, types] = await Promise.all([
    supabase.from("product_models").select("*").eq("id", id).maybeSingle(),
    getClaims(id),
    getProductTypes(),
  ]);
  if (!model) notFound();
  const m = model as ProductModel;
  const s = statsByModel(claims).get(id);
  const finished = (s?.repaired ?? 0) + (s?.replaced ?? 0);

  return (
    <>
      <Link href="/manager/products" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ChevronLeft className="size-4" aria-hidden /> Product insights
      </Link>

      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{m.name}</h1>
          {!m.active && <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Inactive</span>}
          {s?.attention.map((f) => <AttentionBadge key={f.kind} flag={f} />)}
        </div>
        <p className="mt-1 text-sm text-slate-500">
          <span className="font-mono">{m.model_code}</span> · {typeLabel(m.category, types)}
          {s?.lastAt && ` · last warranty claim ${fmtDate(s.lastAt)}`}
        </p>
      </div>

      {!s ? (
        <Card>
          <EmptyState
            title="No warranty claims yet"
            body="No unit of this model has been approved as under warranty. Paid repairs and rejected requests are not counted here."
          />
        </Card>
      ) : (
        <>
          {s.attention.length > 0 && (
            <Card className="mb-6 border-l-4 border-amber-400 p-5">
              <h2 className="text-sm font-semibold text-slate-900">Why this needs attention</h2>
              <ul className="mt-2 space-y-1 text-sm text-slate-700">
                {s.attention.map((f) => (
                  <li key={f.kind}>
                    <span className="font-medium">{f.label}:</span> {f.detail}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatTile label="Warranty claims" value={s.total} sub={s.open ? `${s.open} still in progress` : "All delivered back"} />
            <StatTile label="Last 30 days" value={s.last30} sub={`${s.prev30} in the 30 days before`} />
            <StatTile
              label="Replaced"
              value={s.replaced}
              sub={finished ? `of ${finished} finished claim${finished === 1 ? "" : "s"}; ${s.repaired} repaired` : "No claim finished yet"}
            />
            <StatTile label="Stores" value={s.stores} sub={s.stores === 1 ? "sent this model back" : "have sent this model back"} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Claims per month" subtitle="Last 6 months, by the date the complaint was logged" />
              <div className="p-5">
                <BarList items={claimsByMonth(claims, 6, Date.now(), TIME_ZONE)} unit="claims" />
              </div>
            </Card>
            <Card>
              <CardHeader title="Claims by store" subtitle="All time" />
              <div className="p-5">
                <BarList items={claimsByStore(claims)} unit="claims" />
              </div>
            </Card>
          </div>

          <Card className="mt-6">
            <CardHeader title="Reported faults" subtitle="What was wrong each time, as written on the ticket. Newest first." />
            <ClaimList claims={claims} />
          </Card>
        </>
      )}

      <p className="mt-4 text-xs text-slate-500">
        Counts units approved as under warranty. Paid repairs, rejected requests and requests still waiting for review are not included.
      </p>
    </>
  );
}
