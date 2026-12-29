"use server";
import { revalidatePath } from "next/cache";
import { requireHr } from "@/lib/supabase";

export async function addLocation(_: string | null, form: FormData): Promise<string | null> {
  const { supabase } = await requireHr();
  const name = String(form.get("name") ?? "").trim();
  if (!name || name.length > 100) return "Enter a location name of up to 100 characters.";
  const { error } = await supabase.from("locations").insert({ name });
  if (error) return error.code === "23505" ? "That location already exists." : "Couldn't save. Please try again.";
  revalidatePath("/locations");
  return null;
}
