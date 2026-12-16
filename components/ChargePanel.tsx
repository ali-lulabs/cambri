"use client";

import { useActionState, useState } from "react";
import { saveCharge, setPayment } from "@/app/actions/tickets";
import { fmtDateTime, fmtRs } from "@/lib/format";
import type { TicketFull } from "@/lib/types";
import { Alert, Button } from "./ui";
import { SubmitButton } from "./SubmitButton";
import { WarrantyFields } from "./WarrantyFields";
import { itemChargeText } from "./TicketDetails";

/** Warranty decision and charge per product, plus one payment for the ticket's total. */
export function ChargePanel({ ticket, editable }: { ticket: TicketFull; editable: boolean }) {
  // Remount when the saved values change so the forms reset.
  const sig = ticket.items.map((i) => `${i.id}:${i.under_warranty}:${i.unit_charge}:${i.quantity}`).join("|");
  return <Inner key={`${sig}-${ticket.payment_received_at}`} ticket={ticket} editable={editable} />;
}

/** editable = store's area rep or a manager; support sees it read-only. */
function Inner({ ticket: t, editable }: { ticket: TicketFull; editable: boolean }) {
  const open = t.status !== "DELIVERED" && t.status !== "REJECTED" && editable;
  // Id of the product being edited, if any.
  const [editing, setEditing] = useState<string | null>(null);
  const [saveState, saveAction] = useActionState(saveCharge, undefined);
  const [payState, payAction] = useActionState(setPayment, undefined);
  const paid = !!t.payment_received_at;
  // List each line when there are several, or one line with several units.
  const many = t.items.length > 1 || (t.items[0]?.quantity ?? 1) > 1;

  return (
    <div className="space-y-4 p-5">
      <div>
        <p className="text-sm text-slate-500">
          {t.under_warranty === false ? (many ? "Total to charge" : "Out of warranty") : t.under_warranty ? "Under warranty" : "Warranty not decided for every product"}
        </p>
        <p className="text-2xl font-semibold tabular-nums text-slate-900">{t.under_warranty === false ? fmtRs(t.charge_amount) : "No charge"}</p>
      </div>

      <ul className={many ? "divide-y divide-slate-100 border-t border-slate-100" : ""}>
        {t.items.map((it) => (
          <li key={it.id} className={many ? "py-3" : ""}>
            {editing === it.id ? (
              <form action={saveAction} className="space-y-3">
                <input type="hidden" name="ticket_id" value={t.id} />
                <input type="hidden" name="item_id" value={it.id} />
                {saveState?.error && <Alert>{saveState.error}</Alert>}
                <WarrantyFields
                  itemId={it.id}
                  legend={many ? `${it.product.model_code} · ${it.serial_no}${(it.quantity ?? 1) > 1 ? ` · Qty ${it.quantity}` : ""}` : "Warranty"}
                  defaultWarranty={it.under_warranty}
                  defaultAmount={it.unit_charge}
                  quantity={it.quantity ?? 1}
                />
                <div className="flex gap-2">
                  <Button type="button" variant="secondary" className="flex-1" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                  <SubmitButton className="flex-1">Save</SubmitButton>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-3">
                {many ? (
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium text-slate-900">
                      {it.product.model_code} <span className="font-mono font-normal text-slate-500">· {it.serial_no}</span>{(it.quantity ?? 1) > 1 && <span className="font-normal text-slate-500"> · Qty {it.quantity}</span>}
                    </p>
                    <p className="text-slate-600">
                      {it.under_warranty === null ? "Not decided" : it.under_warranty ? "Under warranty · no charge" : itemChargeText(it)}
                    </p>
                  </div>
                ) : (
                  <span />
                )}
                {open && editing === null && (
                  <Button variant="ghost" size="sm" onClick={() => setEditing(it.id)} aria-label={many ? `Change warranty for ${it.serial_no}` : undefined}>
                    Change
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {t.under_warranty === false && editing === null && (
        <div className="border-t border-slate-100 pt-4">
          {payState?.error && (
            <div className="mb-3">
              <Alert>{payState.error}</Alert>
            </div>
          )}
          {!editable ? (
            <p className={paid ? "text-sm font-medium text-emerald-700" : "text-sm font-medium text-orange-700"}>
              {paid ? `Payment received ${fmtDateTime(t.payment_received_at!)}` : "Payment not received yet"}
              <span className="block text-xs font-normal text-slate-500">Recorded by the area rep</span>
            </p>
          ) : paid ? (
            <div className="flex items-start justify-between gap-3">
              <div className="text-sm">
                <p className="font-medium text-emerald-700">Payment received</p>
                <p className="text-xs text-slate-500">
                  {fmtDateTime(t.payment_received_at!)}
                  {t.payer && ` · ${t.payer.full_name}`}
                </p>
              </div>
              <form action={payAction}>
                <input type="hidden" name="ticket_id" value={t.id} />
                <input type="hidden" name="received" value="false" />
                <SubmitButton variant="ghost" size="sm" pendingText="…">
                  Undo
                </SubmitButton>
              </form>
            </div>
          ) : (
            <form action={payAction} className="space-y-2">
              <input type="hidden" name="ticket_id" value={t.id} />
              <input type="hidden" name="received" value="true" />
              <p className="text-sm font-medium text-orange-700">Payment not received yet</p>
              <SubmitButton variant="success" className="w-full" pendingText="Saving…">
                Mark {fmtRs(t.charge_amount)} received
              </SubmitButton>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
