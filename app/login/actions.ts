"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FORGET_COOKIE } from "@/lib/remember";
import { createClient, signedOutPath } from "@/lib/supabase";

export async function signIn(_: string | null, form: FormData): Promise<string | null> {
  const store = await cookies();
  if (form.has("remember")) store.delete(FORGET_COOKIE);
  else store.set(FORGET_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" });
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? ""),
    password: String(form.get("password") ?? ""),
  });
  if (error) {
    return error.code === "invalid_credentials"
      ? "That email and password don't match. Please try again."
      : "Couldn't sign in right now. Please try again in a few minutes.";
  }
  redirect("/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(await signedOutPath());
}
