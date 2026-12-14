import type { Attention, AttentionKind } from "@/lib/insights/products";
import { cn } from "./ui";

const TONE: Record<AttentionKind, string> = {
  rising: "bg-amber-50 text-amber-800 ring-amber-200",
  replaced: "bg-red-50 text-red-800 ring-red-200",
  volume: "bg-brand-50 text-brand-800 ring-brand-200",
};

/** Why a product is flagged for the manager, e.g. "Claims rising". The full sentence is the tooltip. */
export function AttentionBadge({ flag }: { flag: Attention }) {
  return (
    <span
      title={flag.detail}
      className={cn("inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", TONE[flag.kind])}
    >
      {flag.label}
    </span>
  );
}
