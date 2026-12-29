"use server";
import { revalidatePath } from "next/cache";
import { requireHr } from "@/lib/supabase";
import type { FormResult } from "../employees/actions";

/** A percentage, or undefined with what to tell HR. */
const readPercent = (form: FormData) => {
  const percent = Number(form.get("percent"));
  return Number.isInteger(percent) && percent >= 100 && percent <= 1000 ? percent : undefined;
};
const PERCENT_HELP = "Type the whole percentage, from 100 to 1000. For 30% extra, type 130.";

export async function addHoliday(_: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const day = String(form.get("day") ?? ""), name = String(form.get("name") ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !name) return { error: "Choose the date and type the name of the holiday." };
  const { error } = await supabase.from("holidays").insert({ day, name, type_id: String(form.get("type_id") ?? "") });
  if (error) {
    return { error: error.code === "23505"
      ? "There is already a holiday on that date. If two fall on the same day, remove it and add one with its own type, such as Double holiday."
      : "Couldn't save the holiday. Please try again." };
  }
  revalidatePath("/holidays");
  return { ok: `${name} added.` };
}

export async function removeHoliday(id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { error } = await supabase.from("holidays").delete().eq("id", id);
  if (error) return "Couldn't remove the holiday. Please try again.";
  revalidatePath("/holidays");
  return null;
}

/** Adds a type, or changes the percentage of one. */
export async function saveType(id: string | null, _: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const percent = readPercent(form), name = String(form.get("name") ?? "").trim();
  if (!percent) return { error: PERCENT_HELP };
  if (!id && !name) return { error: "Type a name for this holiday type." };
  const { error } = id
    ? await supabase.from("holiday_types").update({ percent }).eq("id", id)
    : await supabase.from("holiday_types").insert({ name, percent });
  if (error) return { error: error.code === "23505" ? "That holiday type already exists." : "Couldn't save. Please try again." };
  revalidatePath("/holidays");
  return { ok: "Saved." };
}

export async function removeType(id: string): Promise<string | null> {
  const { supabase } = await requireHr();
  const { error } = await supabase.from("holiday_types").delete().eq("id", id);
  if (error) return error.code === "23503" ? "A holiday uses this type, so it can't be removed." : "Couldn't remove it. Please try again.";
  revalidatePath("/holidays");
  return null;
}
