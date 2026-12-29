"use server";
import { redirect } from "next/navigation";
import { authAdmin } from "@/lib/admin";
import { forgetAfterClosing } from "@/lib/forget";
import { findSetup, NO_SETUP } from "@/lib/setup";
import { createClient } from "@/lib/supabase";

export async function setFirstPassword(userId: string, token: string, _: string | null, form: FormData): Promise<string | null> {
  const password = String(form.get("password") ?? "");
  if (password.length < 10) return "Use at least 10 characters.";
  if (password !== form.get("again")) return "The two passwords don't match.";
  const user = await findSetup(String(userId), String(token));
  if (!user) return "This link no longer works. Ask for a new one.";

  const { error } = await authAdmin().updateUserById(user.id, { password, app_metadata: NO_SETUP });
  if (error) return error.code === "weak_password" ? "That password is too easy to guess. Try a longer one." : "Couldn't save the password. Please try again.";

  await forgetAfterClosing();
  const supabase = await createClient();
  const signedIn = await supabase.auth.signInWithPassword({ email: user.email!, password });
  if (signedIn.error) redirect("/login");
  await supabase.rpc("password_changed");
  redirect("/");
}
