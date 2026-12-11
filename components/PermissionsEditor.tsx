"use client";

import { useActionState, useEffect, useState } from "react";
import { setUserPermissions } from "@/app/actions/admin";
import { PERMISSION_LABEL } from "@/lib/permissions";
import type { Permission } from "@/lib/types";
import { PermissionSelect } from "./PermissionSelect";
import { Button } from "./ui";

/** Shows a user's extra admin rights as chips; "Edit" opens a searchable multi-select in place. */
export function PermissionsEditor({ userId, name, current }: { userId: string; name: string; current: Permission[] }) {
  const [state, formAction, pending] = useActionState(setUserPermissions, undefined);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);

  // Close after a successful save and show a short confirmation.
  useEffect(() => {
    if (state?.ok) {
      setOpen(false);
      setSaved(true);
    }
  }, [state]);

  if (!open) {
    return (
      <div className="flex min-w-44 flex-wrap items-center gap-1.5">
        {current.length ? (
          current.map((k) => (
            <span key={k} className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800 ring-1 ring-inset ring-brand-200">
              {PERMISSION_LABEL[k]}
            </span>
          ))
        ) : (
          <span className="text-slate-400">None</span>
        )}
        <button
          type="button"
          onClick={() => {
            setSaved(false);
            setOpen(true);
          }}
          aria-label={`Edit extra access for ${name}`}
          className="text-sm font-medium text-brand-700 hover:underline"
        >
          Edit
        </button>
        {saved && (
          <span role="status" className="text-xs text-emerald-700">
            Saved
          </span>
        )}
      </div>
    );
  }

  return (
    <form action={formAction} className="w-72 rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
      <input type="hidden" name="id" value={userId} />
      <label htmlFor={`perm-${userId}`} className="mb-2 block text-xs text-slate-600">
        Choose what <span className="font-medium text-slate-900">{name}</span> is allowed to do.
      </label>
      <PermissionSelect id={`perm-${userId}`} selected={current} inline />
      {state?.error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {state.error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
