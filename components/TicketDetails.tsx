import type { ReactNode } from "react";
import { typeLabel } from "@/lib/tickets/status";
import { fmtDateTime, fmtRs } from "@/lib/format";
import type { Dispatcher, TicketFull, TicketItem } from "@/lib/types";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 py-2.5 text-sm sm:grid-cols-[10rem_1fr]">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-slate-900">{children}</dd>
    </div>
  );
}

const dispatcherText = (d: Dispatcher | null) =>
  d ? [d.name, d.phone, d.vehicle].filter(Boolean).join(" · ") : null;

/** "Out of warranty · Rs 500 each × 3 = Rs 1,500" or "Under warranty". */
export function itemChargeText(it: Pick<TicketItem, "under_warranty" | "unit_charge" | "charge_amount" | "quantity">) {
  if (it.under_warranty === null) return "Warranty not decided";
  if (it.under_warranty) return "Under warranty";
  const qty = it.quantity ?? 1;
  return qty > 1
    ? `Out of warranty · ${fmtRs(it.unit_charge)} each × ${qty} = ${fmtRs(it.charge_amount)}`
    : `Out of warranty · ${fmtRs(it.charge_amount)}`;
}

/** Every product on the ticket with its quantity, fault, warranty and result. */
export function ProductList({ items }: { items: TicketItem[] }) {
  return (
    <ol className="space-y-3">
      {items.map((it, i) => (
        <li key={it.id} className="rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium">
              {items.length > 1 && <span className="text-slate-500">{i + 1}. </span>}
              {it.product.name}
              <span className="font-normal text-slate-500"> · {it.product.model_code} · {typeLabel(it.product.category)}</span>
            </p>
            <span className="shrink-0 rounded-md bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-slate-700 ring-1 ring-inset ring-slate-200">
              Qty {it.quantity ?? 1}
            </span>
          </div>
          <p className="mt-0.5 text-slate-600">
            S/N <span className="font-mono text-slate-900">{it.serial_no}</span>
          </p>
          <p className="mt-1 text-slate-700">{it.issue_description}</p>
          <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
            <span className={it.under_warranty === false ? "font-medium text-slate-900" : "text-slate-600"}>{itemChargeText(it)}</span>
            {it.resolution && (
              <span className="text-teal-800">
                {it.resolution === "repair" ? (
                  "Repaired"
                ) : (
                  <>
                    Replaced with <span className="font-mono">{it.replacement_serial_no}</span>
                  </>
                )}
              </span>
            )}
          </p>
        </li>
      ))}
    </ol>
  );
}

export function TicketDetails({ ticket, showStore = true }: { ticket: TicketFull; showStore?: boolean }) {
  const t = ticket;
  const many = t.items.length > 1;
  const units = t.items.reduce((sum, it) => sum + (it.quantity ?? 1), 0);
  return (
    <dl className="divide-y divide-slate-100">
      <Row label={many || units > 1 ? `Products (${t.items.length}${units !== t.items.length ? `, ${units} units` : ""})` : "Product"}>
        <ProductList items={t.items} />
      </Row>
      {showStore && (
        <Row label="Store">
          {t.store.name}
          <span className="text-slate-500"> · {t.store.city}</span>
          {t.store.address && <span className="block text-xs text-slate-500">{t.store.address}</span>}
        </Row>
      )}
      {showStore && <Row label="Area rep">{t.store.area_rep?.full_name ?? <span className="text-slate-500">None (managers review)</span>}</Row>}
      <Row label="Reported by">{t.store_manager_name} (store manager)</Row>
      <Row label="Logged by">
        {t.creator?.full_name ?? "—"} <span className="text-slate-500">· {fmtDateTime(t.created_at)}</span>
      </Row>
      {t.approver && <Row label="Approved by">{t.approver.full_name}</Row>}
      <Row label="Warranty">
        {t.under_warranty === null ? (
          <span className="text-slate-500">Decided on review</span>
        ) : t.under_warranty ? (
          many ? "All under warranty · no charge" : "Under warranty · no charge"
        ) : (
          <span className="font-medium">{fmtRs(t.charge_amount)} total charge</span>
        )}
      </Row>
      {t.under_warranty === false && (
        <Row label="Payment">
          {t.payment_received_at ? (
            <span className="text-emerald-700">
              Received {fmtDateTime(t.payment_received_at)}
              {t.payer && <span className="text-slate-500"> · recorded by {t.payer.full_name}</span>}
            </span>
          ) : (
            <span className="font-medium text-orange-700">Not received yet</span>
          )}
        </Row>
      )}
      {t.rejection_reason && (
        <Row label="Rejection reason">
          <span className="text-red-700">{t.rejection_reason}</span>
        </Row>
      )}
      {t.pickup && <Row label="Pickup by">{dispatcherText(t.pickup)}</Row>}
      {t.ret && <Row label="Return by">{dispatcherText(t.ret)}</Row>}
    </dl>
  );
}
