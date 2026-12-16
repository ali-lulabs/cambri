"use client";

import { useActionState, useEffect, useState } from "react";
import { setUserPassword } from "@/app/actions/account";
import { Button, Input } from "./ui";

/** Random 12-character password without look-alike characters (0/O, 1/l/I). */
function generate() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(12));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** Admin → Users: a manager sets a new password for someone, e.g. after they forgot it. */
export function SetPasswordEditor({ userId, name }: { userId: string; name: string }) {
  const [state, formAction, pending] = useActionState(setUserPassword, undefined);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (state?.ok) setOpen(false);
  }, [state]);

  if (!open) {
    return (
      <div className="flex flex-col items-start gap-0.5">
        <button
          type="button"
          onClick={() => {
            setPassword("");
            setOpen(true);
          }}
          aria-label={`Set a new password for ${name}`}
          className="whitespace-nowrap text-sm font-medium text-brand-700 hover:underline"
        >
          Set password
        </button>
        {state?.ok && (
          <span role="status" className="text-xs text-emerald-700">
            Password set
          </span>
        )}
      </div>
    );
  }

  return (
    <form action={formAction} className="w-64 rounded-lg bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
      <input type="hidden" name="id" value={userId} />
      <label htmlFor={`pw-${userId}`} className="mb-2 block text-xs text-slate-600">
        New password for <span className="font-medium text-slate-900">{name}</span>. Give it to them in person or by phone.
      </label>
      <div className="flex gap-2">
        <Input
          id={`pw-${userId}`}
          name="password"
          type="text"
          autoComplete="off"
          spellCheck={false}
          minLength={8}
          maxLength={72}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="font-mono"
          autoFocus
        />
        <Button type="button" size="sm" variant="secondary" onClick={() => setPassword(generate())}>
          Generate
        </Button>
      </div>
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
