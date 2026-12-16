"use client";

import { useActionState, useState, type ReactNode } from "react";
import { CheckCircle2, Clock } from "lucide-react";
import { approveTicket, recordOutcome, transitionTicket } from "@/app/actions/tickets";
import { WarrantyFields } from "./WarrantyFields";
import type { Dispatcher, TicketItem, TicketStatus } from "@/lib/types";
import { Alert, Button, Field, Input, Select, Textarea, cn } from "./ui";
import { SubmitButton } from "./SubmitButton";

type Props = { ticketId: string; status: TicketStatus; dispatchers: Dispatcher[]; items: TicketItem[] };

/** "F1 · SN123", used wherever a form asks something per product. */
const itemLabel = (it: TicketItem) => (
  <>
    {it.product.model_code} <span className="font-mono font-normal text-slate-500">· {it.serial_no}</span>
    {(it.quantity ?? 1) > 1 && <span className="font-normal text-slate-500"> · Qty {it.quantity}</span>}
  </>
);

/**
 * Shows only the actions valid for the ticket's current step and the viewer's role:
 * review (approve/reject) for the store's area rep or a manager; every later step
 * for support or a manager. Others see who the ticket is waiting on.
 */
export function ActionPanel({
  ticketId,
  status,
  dispatchers,
  items,
  canReview,
  canLogistics,
  reviewer,
}: Props & { canReview: boolean; canLogistics: boolean; reviewer: string }) {
  const closed = status === "DELIVERED" || status === "REJECTED";
  if (!closed && status === "SUBMITTED" && !canReview) {
    return <Waiting title="Waiting for review" body={`${reviewer} will approve or reject this request.`} />;
  }
  if (!closed && status !== "SUBMITTED" && !canLogistics) {
    return (
      <Waiting
        title="With the support team"
        body="Support arranges pickup, records the repair and sends the unit back. Each step will appear here."
      />
    );
  }
  // Remount on status change so stale errors/inputs are cleared.
  return <Steps key={status} ticketId={ticketId} status={status} dispatchers={dispatchers} items={items} />;
}

function Waiting({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex items-start gap-3 text-sm">
      <Clock className="mt-0.5 size-5 shrink-0 text-slate-400" aria-hidden />
      <div>
        <p className="font-medium text-slate-900">{title}</p>
        <p className="text-slate-500">{body}</p>
      </div>
    </div>
  );
}

function Steps({ ticketId, status, dispatchers, items }: Props) {
  const [mode, setMode] = useState<"a" | "b">("a");
  const many = items.length > 1;
  const units = many ? "units" : "unit";

  switch (status) {
    case "SUBMITTED":
      return mode === "a" ? (
        <ApproveForm ticketId={ticketId} items={items}>
          <div className="flex gap-2">
            <SubmitButton variant="success" className="flex-1" pendingText="Approving…">
              Approve
            </SubmitButton>
            <Button type="button" variant="danger" className="flex-1" onClick={() => setMode("b")}>
              Reject…
            </Button>
          </div>
        </ApproveForm>
      ) : (
        <StepForm ticketId={ticketId} to="REJECTED" title="Reject request" help="The store rep will see this reason.">
          <NoteField required label="Reason" placeholder="e.g. Physical damage, not covered by warranty" />
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => setMode("a")}>
              Back
            </Button>
            <SubmitButton variant="danger" className="flex-1" pendingText="Rejecting…">
              Confirm reject
            </SubmitButton>
          </div>
        </StepForm>
      );

    case "APPROVED":
      return (
        <StepForm ticketId={ticketId} to="PICKUP_SCHEDULED" title="Schedule pickup" help="Assigning a dispatcher creates the pickup slip.">
          <DispatcherField dispatchers={dispatchers} />
          <NoteField placeholder="Optional instructions for the dispatcher" />
          <SubmitButton className="w-full" pendingText="Generating slip…">
            Assign &amp; create pickup slip
          </SubmitButton>
        </StepForm>
      );

    case "PICKUP_SCHEDULED":
      return (
        <StepForm ticketId={ticketId} to="PICKED_UP" title="Pickup in progress" help={`Mark it collected once the dispatcher has the ${units}.`}>
          <NoteField placeholder="Optional note" />
          <SubmitButton className="w-full">Mark collected from store</SubmitButton>
        </StepForm>
      );

    case "PICKED_UP":
      return (
        <StepForm ticketId={ticketId} to="RECEIVED_AT_PLANT" title="In transit to plant" help={`Confirm when the ${units} ${many ? "arrive" : "arrives"} at the plant.`}>
          <NoteField placeholder="Optional note, e.g. bay number" />
          <SubmitButton className="w-full">Mark received at plant</SubmitButton>
        </StepForm>
      );

    case "RECEIVED_AT_PLANT":
      return <OutcomeForm ticketId={ticketId} items={items} />;

    case "REPAIRED":
    case "REPLACED":
      return (
        <StepForm ticketId={ticketId} to="RETURN_SCHEDULED" title="Schedule return" help="Assigning a dispatcher creates the return slip.">
          <DispatcherField dispatchers={dispatchers} />
          <NoteField placeholder="Optional instructions" />
          <SubmitButton className="w-full" pendingText="Generating slip…">
            Assign &amp; create return slip
          </SubmitButton>
        </StepForm>
      );

    case "RETURN_SCHEDULED":
      return (
        <StepForm ticketId={ticketId} to="DELIVERED" title="Out for return" help={`Close the ticket once the store has the ${units}.`}>
          <NoteField placeholder="Optional note, e.g. received by" />
          <SubmitButton variant="success" className="w-full">
            Mark delivered to store
          </SubmitButton>
        </StepForm>
      );

    default:
      return (
        <div className="flex items-start gap-3 text-sm text-slate-600">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" aria-hidden />
          <p>This ticket is closed. No further action needed.</p>
        </div>
      );
  }
}

function StepForm({
  ticketId,
  to,
  title,
  help,
  children,
}: {
  ticketId: string;
  to: TicketStatus;
  title: string;
  help: string;
  children: ReactNode;
}) {
  const [state, action] = useActionState(transitionTicket, undefined);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="ticket_id" value={ticketId} />
      <input type="hidden" name="to" value={to} />
      <div>
        <p className="font-medium text-slate-900">{title}</p>
        <p className="text-sm text-slate-500">{help}</p>
      </div>
      {state?.error && <Alert>{state.error}</Alert>}
      {children}
    </form>
  );
}

function ApproveForm({ ticketId, items, children }: { ticketId: string; items: TicketItem[]; children: ReactNode }) {
  const [state, action] = useActionState(approveTicket, undefined);
  const many = items.length > 1;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="ticket_id" value={ticketId} />
      <div>
        <p className="font-medium text-slate-900">Review this request</p>
        <p className="text-sm text-slate-500">
          {many ? `Set the warranty for each of the ${items.length} products, then approve to arrange a pickup.` : "Approve to arrange a pickup from the store."}
        </p>
      </div>
      {state?.error && <Alert>{state.error}</Alert>}
      {items.map((it) => (
        <div key={it.id} className={cn(many && "rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200")}>
          <input type="hidden" name="item_id" value={it.id} />
          <WarrantyFields
            itemId={it.id}
            legend={many ? itemLabel(it) : (it.quantity ?? 1) > 1 ? <>Warranty · Qty {it.quantity}</> : "Warranty"}
            autoFocus={!many}
            quantity={it.quantity ?? 1}
            defaultWarranty={it.under_warranty}
            defaultAmount={it.unit_charge}
          />
        </div>
      ))}
      <NoteField placeholder="Optional note, e.g. invoice checked" />
      {children}
    </form>
  );
}

/** Plant step: each product is either repaired or replaced with a new unit. */
function OutcomeForm({ ticketId, items }: { ticketId: string; items: TicketItem[] }) {
  const [state, action] = useActionState(recordOutcome, undefined);
  const [choice, setChoice] = useState<Record<string, "repair" | "replace">>({});
  const [serial, setSerial] = useState<Record<string, string>>({});
  const many = items.length > 1;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="ticket_id" value={ticketId} />
      <div>
        <p className="font-medium text-slate-900">Record the result</p>
        <p className="text-sm text-slate-500">
          {many ? "Choose what happened to each product. Repaired units and new units go back together." : "Repaired: the same unit goes back. Replaced: a new unit goes back."}
        </p>
      </div>
      {state?.error && <Alert>{state.error}</Alert>}
      {items.map((it) => {
        const c = choice[it.id] ?? null;
        return (
          <fieldset key={it.id} className={cn("space-y-3", many && "rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200")}>
            <input type="hidden" name="item_id" value={it.id} />
            {many && <legend className="float-left mb-2 text-sm font-medium text-slate-900">{itemLabel(it)}</legend>}
            <div className="clear-both grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 text-sm font-medium">
              {(["repair", "replace"] as const).map((v) => (
                <label
                  key={v}
                  className={cn(
                    "cursor-pointer rounded-md py-1.5 text-center has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500",
                    c === v ? "bg-white shadow-sm" : "text-slate-600",
                  )}
                >
                  <input
                    type="radio"
                    name={`resolution_${it.id}`}
                    value={v}
                    required
                    checked={c === v}
                    onChange={() => setChoice((s) => ({ ...s, [it.id]: v }))}
                    className="sr-only"
                  />
                  {v === "repair" ? "Repaired" : "Replaced"}
                </label>
              ))}
            </div>
            {c === "replace" && (
              <Field label="New unit serial no." htmlFor={`replacement_serial_${it.id}`}>
                <Input
                  id={`replacement_serial_${it.id}`}
                  name={`replacement_serial_${it.id}`}
                  required
                  className="font-mono uppercase"
                  autoComplete="off"
                  value={serial[it.id] ?? ""}
                  onChange={(e) => setSerial((s) => ({ ...s, [it.id]: e.target.value }))}
                />
              </Field>
            )}
          </fieldset>
        );
      })}
      <NoteField label={many ? "Note" : "What was done?"} placeholder="e.g. Replaced motor capacitor, tested OK" />
      <SubmitButton className="w-full">{many ? "Save results" : "Save result"}</SubmitButton>
    </form>
  );
}

function NoteField({ label = "Note", placeholder, required }: { label?: string; placeholder?: string; required?: boolean }) {
  return (
    <Field label={label} htmlFor="note">
      <Textarea id="note" name="note" rows={2} placeholder={placeholder} required={required} />
    </Field>
  );
}

function DispatcherField({ dispatchers }: { dispatchers: Dispatcher[] }) {
  return (
    <Field label="Dispatcher" htmlFor="dispatcher_id">
      <Select id="dispatcher_id" name="dispatcher_id" required defaultValue="">
        <option value="" disabled>
          Choose a dispatcher…
        </option>
        {dispatchers.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
            {d.vehicle ? ` · ${d.vehicle}` : ""}
          </option>
        ))}
      </Select>
    </Field>
  );
}
