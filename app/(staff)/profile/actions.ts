"use server";
import { createClient as createPlainClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import type { FormResult } from "@/app/(staff)/employees/actions";
import { authAdmin } from "@/lib/admin";
import { NO_SETUP } from "@/lib/setup";
import { requireStaff } from "@/lib/supabase";

export async function newPin(): Promise<{ pin: string; expiresAt: string } | { error: string }> {
  const { supabase } = await requireStaff();
  const { data, error } = await supabase.rpc("new_override_pin");
  return error ? { error: "Couldn't create a PIN. Please try again." } : data;
}

export async function changePassword(_: FormResult, form: FormData): Promise<FormResult> {
  const { supabase, staff, email } = await requireStaff({ allowTemporaryPassword: true });
  const current = String(form.get("current") ?? "");
  const password = String(form.get("password") ?? "");
  if (password.length < 10) return { error: "Use at least 10 characters." };
  if (password !== form.get("again")) return { error: "The two new passwords don't match." };
  if (password === current) return { error: "Choose a password you haven't used here." };

  const check = createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const signedIn = await check.auth.signInWithPassword({ email, password: current });
  if (signedIn.error) {
    return { error: signedIn.error.code === "invalid_credentials" ? "The current password isn't right." : "Couldn't check the password. Please try again." };
  }
  await check.auth.signOut({ scope: "local" });

  const { error } = await authAdmin().updateUserById(staff.user_id, { password, app_metadata: NO_SETUP });
  if (error) {
    return { error: error.code === "weak_password" ? "That password is too easy to guess. Try a longer one." : "Couldn't change the password. Please try again." };
  }
  // A new password signs the person out everywhere, so sign this browser back in.
  await supabase.auth.signInWithPassword({ email, password });
  const done = await supabase.rpc("password_changed");
  if (done.error) return { error: "The password was changed, but something went wrong. Please sign in again." };
  revalidatePath("/profile");
  return { ok: "Password changed." };
}
