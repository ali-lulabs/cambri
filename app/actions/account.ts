"use server";

import { createClient as createPlainClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getProfile } from "@/lib/auth";
import type { FormState } from "./auth";

const MIN_LENGTH = 8;

/** Checks a new password; returns an error message or null. */
function checkNew(password: string, confirm?: string): string | null {
  if (password.length < MIN_LENGTH) return `The new password must be at least ${MIN_LENGTH} characters.`;
  if (password.length > 72) return "The new password must be 72 characters or fewer.";
  if (confirm !== undefined && password !== confirm) return "The two new passwords don't match.";
  return null;
}

/** The signed-in user changes their own password. Needs the current one; no email involved. */
export async function changeOwnPassword(_prev: FormState, f: FormData): Promise<FormState> {
  const profile = await getProfile();
  if (!profile?.email) return { error: "Please sign in again." };
  const current = String(f.get("current_password") ?? "");
  const next = String(f.get("new_password") ?? "");
  const confirm = String(f.get("confirm_password") ?? "");
  if (!current) return { error: "Enter your current password." };
  const bad = checkNew(next, confirm);
  if (bad) return { error: bad };
  if (next === current) return { error: "Choose a password different from your current one." };

  // Confirm the current password with a throwaway client, so the signed-in session is untouched.
  const check = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: signInError } = await check.auth.signInWithPassword({ email: profile.email, password: current });
  if (signInError) return { error: "Your current password is not correct." };
  await check.auth.signOut({ scope: "local" });

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: error.message };
  return { ok: true, message: "Password changed. Use the new one next time you sign in." };
}

/** A manager sets a new password for another user (for someone who forgot theirs). */
export async function setUserPassword(_prev: FormState, f: FormData): Promise<FormState> {
  const me = await getProfile();
  if (!me || me.role !== "manager") return { error: "Only managers can set passwords." };
  const id = String(f.get("id") ?? "").trim();
  const password = String(f.get("password") ?? "");
  const bad = checkNew(password);
  if (bad) return { error: bad };
  if (!id) return { error: "Choose a user." };

  const { error } = await createAdminClient().auth.admin.updateUserById(id, { password });
  if (error) return { error: error.message };
  return { ok: true, message: "Password set. Give it to them; they can change it on their Account page." };
}
