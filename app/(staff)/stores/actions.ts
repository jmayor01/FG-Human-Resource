"use server";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { KIOSK_COOKIE, requireHr } from "@/lib/supabase";

export async function addStore(_: string | null, form: FormData): Promise<string | null> {
  const { supabase } = await requireHr();
  const name = String(form.get("name") ?? "").trim();
  if (!name || name.length > 100) return "Enter a store name of up to 100 characters.";
  const { error } = await supabase.from("locations").insert({ name });
  if (error?.code === "23505") {
    // The name may belong to a deleted store, which then comes back.
    const { data: restored } = await supabase.rpc("restore_store", { p_name: name });
    if (!restored) return "That store already exists.";
  } else if (error) return "Couldn't save. Please try again.";
  revalidatePath("/stores");
  return null;
}

export async function deleteStore(id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { data: working, error } = await supabase.rpc("delete_store", { p_id: id });
  if (error) return "Couldn't delete the store. Please try again.";
  if (working > 0) return `${working === 1 ? "1 person is" : `${working} people are`} still timed in here. Time them out first, then delete the store.`;
  const store = await cookies();
  const token = store.get(KIOSK_COOKIE)?.value;
  // If this device was the store's, it goes back to opening on the staff pages.
  if (token && !(await supabase.rpc("kiosk_info", { p_token: token })).data) store.delete(KIOSK_COOKIE);
  revalidatePath("/stores");
  return null;
}

function deviceName(userAgent: string) {
  if (/iPad|Tablet|Android(?!.*Mobile)/.test(userAgent)) return "Tablet";
  return /iPhone|Android/.test(userAgent) ? "Phone" : "Computer";
}

/** Makes the device that sends this the store's attendance device. */
export async function setUpDevice(storeId: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { data: open } = await supabase.from("locations").select("id").eq("id", storeId).is("deleted_at", null).maybeSingle();
  if (!open) return "This store was deleted. Please refresh the page.";
  const store = await cookies();
  const oldToken = store.get(KIOSK_COOKIE)?.value;
  const token = randomBytes(32).toString("base64url");
  const { error } = await supabase.from("kiosks").insert({
    name: deviceName((await headers()).get("user-agent") ?? ""),
    location_id: storeId,
    token_hash: createHash("sha256").update(token).digest("hex"),
  });
  if (error) return "Couldn't set up this device. Please try again.";
  if (oldToken) {
    // It moved here, so its earlier setup shouldn't stay in the list.
    const { data: old } = await supabase.rpc("kiosk_info", { p_token: oldToken });
    if (old) await supabase.from("kiosks").update({ revoked_at: new Date().toISOString() }).eq("id", old.id);
  }
  store.set(KIOSK_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/",
    maxAge: 60 * 60 * 24 * 400, // the longest browsers allow
  });
  // Signs HR out here, so staff using the device can't open employee records.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/kiosk");
}

export async function disconnectDevice(id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const store = await cookies();
  const token = store.get(KIOSK_COOKIE)?.value;
  const { data: here } = token ? await supabase.rpc("kiosk_info", { p_token: token }) : { data: null };
  const { error } = await supabase.from("kiosks").update({ revoked_at: new Date().toISOString() }).eq("id", id);
  if (error) return "Couldn't disconnect the device. Please try again.";
  // This phone goes back to opening on the staff pages.
  if (here?.id === id) store.delete(KIOSK_COOKIE);
  revalidatePath("/stores");
  return null;
}
