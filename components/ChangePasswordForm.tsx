"use client";

import { useActionState, useEffect, useRef } from "react";
import { changeOwnPassword } from "@/app/actions/account";
import { Alert, Field, Input } from "./ui";
import { SubmitButton } from "./SubmitButton";

/** Current password + new password twice. */
export function ChangePasswordForm({ email }: { email: string }) {
  const [state, action] = useActionState(changeOwnPassword, undefined);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);

  return (
    <form ref={form} action={action} className="space-y-4">
      {state?.error && <Alert>{state.error}</Alert>}
      {state?.ok && <Alert tone="success">{state.message}</Alert>}
      {/* Lets password managers save the new password against the right account. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <Field label="Current password" htmlFor="current_password">
        <Input id="current_password" name="current_password" type="password" autoComplete="current-password" required />
      </Field>
      <Field label="New password" htmlFor="new_password" hint="At least 8 characters.">
        <Input id="new_password" name="new_password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
      </Field>
      <Field label="New password again" htmlFor="confirm_password">
        <Input id="confirm_password" name="confirm_password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
      </Field>
      <SubmitButton className="w-full" pendingText="Saving…">
        Change password
      </SubmitButton>
    </form>
  );
}
