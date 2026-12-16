"use client";

import { useState } from "react";
import { fmtRs } from "@/lib/format";
import { Input, cn } from "./ui";

/** "Under warranty" vs "Out of warranty + amount" picker. */
export function WarrantyFields({
  defaultWarranty = null,
  defaultAmount = null,
  itemId,
  legend = "Warranty",
  autoFocus = true,
  quantity = 1,
}: {
  defaultWarranty?: boolean | null;
  /** Saved price for one unit. */
  defaultAmount?: number | null;
  /** Units on this product line; the amount entered is per unit. */
  quantity?: number;
  /** The product this choice is for; field names end in it so one form can hold several. */
  itemId: string;
  legend?: React.ReactNode;
  autoFocus?: boolean;
}) {
  const [choice, setChoice] = useState<"yes" | "no" | null>(
    defaultWarranty === null ? null : defaultWarranty ? "yes" : "no",
  );
  const [amount, setAmount] = useState(defaultAmount == null ? "" : String(defaultAmount));
  const unit = Number(amount.replace(/[,\s]/g, "").replace(/^rs\.?/i, ""));

  return (
    <fieldset className="space-y-3">
      <legend className="mb-1.5 text-sm font-medium text-slate-700">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["yes", "Under warranty", "Free repair"],
            ["no", "Out of warranty", "Customer pays"],
          ] as const
        ).map(([value, label, hint]) => (
          <label
            key={value}
            className={cn(
              "cursor-pointer rounded-lg px-3 py-2.5 ring-1 ring-inset transition-colors",
              choice === value ? "bg-brand-50 ring-2 ring-brand-500" : "bg-white ring-slate-300 hover:bg-slate-50",
            )}
          >
            <input
              type="radio"
              name={`warranty_${itemId}`}
              value={value}
              required
              checked={choice === value}
              onChange={() => setChoice(value)}
              className="sr-only"
            />
            <span className="block text-sm font-medium text-slate-900">{label}</span>
            <span className="block text-xs text-slate-500">{hint}</span>
          </label>
        ))}
      </div>
      {choice === "no" && (
        <div className="space-y-1.5">
          <label htmlFor={`charge_amount_${itemId}`} className="block text-sm font-medium text-slate-700">
            {quantity > 1 ? "Charge per unit" : "Amount to charge"}
          </label>
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">Rs</span>
            <Input
              id={`charge_amount_${itemId}`}
              name={`charge_amount_${itemId}`}
              inputMode="decimal"
              required
              autoFocus={autoFocus}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 2500"
              className="pl-9 tabular-nums"
            />
          </div>
          {quantity > 1 && (
            <p className="text-xs text-slate-500" aria-live="polite">
              × {quantity} units
              {Number.isFinite(unit) && unit > 0 && (
                <>
                  {" "}= <span className="font-medium text-slate-900">{fmtRs(Math.round(unit * quantity * 100) / 100)}</span>
                </>
              )}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
