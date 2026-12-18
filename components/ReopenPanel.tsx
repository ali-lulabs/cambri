"use client";

import { useActionState, useState } from "react";
import { RotateCcw } from "lucide-react";
import { reopenTicket } from "@/app/actions/tickets";
import type { TicketStatus } from "@/lib/types";
import { Button, Textarea } from "./ui";

/** Closed ticket (rejected or delivered): send it back for review, with a reason. */
export function ReopenPanel({ ticketId, status }: { ticketId: string; status: TicketStatus }) {
  const [state, formAction, pending] = useActionState(reopenTicket, undefined);
  const [open, setOpen] = useState(false);
  const delivered = status === "DELIVERED";

  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-semibold text-slate-900">{delivered ? "Delivered" : "Rejected"} · closed</h2>
        <p className="mt-1 text-sm text-slate-500">
          {delivered
            ? "If the fault is back or something went wrong, reopen it to review it again and arrange a new pickup."
            : "If the rejection was a mistake or new information came in, reopen it to review it again."}
        </p>
      </div>
      {!open ? (
        <Button type="button" variant="secondary" className="w-full" onClick={() => setOpen(true)}>
          <RotateCcw className="size-4" aria-hidden /> Reopen ticket
        </Button>
      ) : (
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="ticket_id" value={ticketId} />
          <div className="space-y-1.5">
            <label htmlFor="reopen-reason" className="block text-sm font-medium text-slate-700">
              Why is it being reopened?
            </label>
            <Textarea id="reopen-reason" name="reason" rows={3} maxLength={500} required autoFocus placeholder="e.g. Customer reports the same fault again" />
            <p className="text-xs text-slate-500">
              It goes back to <span className="font-medium text-slate-700">Submitted</span> for review. Earlier steps stay in the activity;
              {delivered ? " warranty decisions and charges are kept and can be changed." : " the old rejection reason stays there too."}
            </p>
          </div>
          {state?.error && (
            <p role="alert" className="text-sm text-red-700">
              {state.error}
            </p>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>
              {pending ? "Reopening…" : "Reopen ticket"}
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
