"use server";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { KIOSK_COOKIE, requireHr } from "@/lib/supabase";

export async function setUpDevice(_: string | null, form: FormData): Promise<string | null> {
  const { supabase } = await requireHr();
  const name = String(form.get("name") ?? "").trim();
  const location_id = String(form.get("location_id") ?? "");
  if (!name || !location_id) return "Enter a name and choose a location.";
  const token = randomBytes(32).toString("base64url");
  const { error } = await supabase.from("kiosks").insert({
    name, location_id, token_hash: createHash("sha256").update(token).digest("hex"),
  });
  if (error) return "Couldn't set up the device. Please try again.";
  (await cookies()).set(KIOSK_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/",
    maxAge: 60 * 60 * 24 * 400, // the longest browsers allow
  });
  // Signs HR out here, so staff using the device can't open employee records.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/kiosk");
}

export async function disconnectDevice(id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { error } = await supabase.from("kiosks").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  if (error) return "Couldn't disconnect the device. Please try again.";
  revalidatePath("/devices");
  return null;
}
