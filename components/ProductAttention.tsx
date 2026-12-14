import Link from "next/link";
import type { ModelStats } from "@/lib/insights/products";
import type { ProductModel } from "@/lib/types";
import { AttentionBadge } from "./AttentionBadge";
import { BarList } from "./BarList";
import { Card, CardHeader, buttonClass } from "./ui";

/**
 * Dashboard section: the product models a manager should look at (and why),
 * next to the models with the most warranty claims in the last 90 days.
 */
export function ProductAttention({
  flagged,
  topClaimed,
  models,
  hasClaims,
}: {
  /** Flagged models, most urgent first. */
  flagged: ModelStats[];
  topClaimed: ModelStats[];
  models: Map<string, Pick<ProductModel, "model_code" | "name">>;
  hasClaims: boolean;
}) {
  return (
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Products needing attention"
            subtitle="Models whose warranty claims are rising, high, or often end in a replacement"
            action={
              <Link href="/manager/products" className={buttonClass("secondary", "sm")}>
                All products
              </Link>
            }
          />
          {flagged.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">
              No product stands out right now. {!hasClaims ? "No warranty claims have been approved yet." : "Claims are steady across models."}
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {flagged.slice(0, 6).map((s) => {
                const m = models.get(s.modelId)!;
                return (
                  <li key={s.modelId} className="relative px-5 py-3.5 hover:bg-brand-50/50">
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                      <p className="min-w-0 text-sm">
                        <Link href={`/manager/products/${s.modelId}`} className="font-medium text-brand-700 after:absolute after:inset-0">
                          <span className="font-mono">{m.model_code}</span>
                        </Link>
                        <span className="text-slate-900"> · {m.name}</span>
                      </p>
                      <p className="flex flex-wrap gap-1.5">
                        {s.attention.map((f) => (
                          <AttentionBadge key={f.kind} flag={f} />
                        ))}
                      </p>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{s.attention.map((f) => f.detail).join(" ")}</p>
                  </li>
                );
              })}
            </ul>
          )}
          {flagged.length > 6 && (
            <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-500">
              And {flagged.length - 6} more. Tick &quot;Only products needing attention&quot; on the{" "}
              <Link href="/manager/products" className="font-medium text-brand-700 hover:underline">
                product insights
              </Link>{" "}
              page to see them all.
            </p>
          )}
        </Card>
        <Card>
          <CardHeader title="Most warranty claims" subtitle="By model, last 90 days" />
          <div className="p-5">
            {topClaimed.length ? (
              <BarList
                unit="claims"
                items={topClaimed.map((s) => {
                  const m = models.get(s.modelId)!;
                  return { label: `${m.model_code} · ${m.name}`, value: s.last90, href: `/manager/products/${s.modelId}`, hint: `${s.total} all time` };
                })}
              />
            ) : (
              <p className="text-sm text-slate-500">No warranty claims in the last 90 days.</p>
            )}
          </div>
        </Card>
      </div>
  );
}
