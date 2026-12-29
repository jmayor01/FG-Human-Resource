"use server";
import { revalidatePath } from "next/cache";
import type { FormResult } from "@/app/(staff)/employees/actions";
import { requireHr } from "@/lib/supabase";

export async function addRecord(_: FormResult, form: FormData): Promise<FormResult> {
  const { supabase } = await requireHr();
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const at = new Date(`${text("at")}:00+08:00`); // typed as Philippine time
  if (!text("employee_id") || !text("location_id") || !text("reason") || Number.isNaN(at.getTime())) {
    return { error: "Fill in every field." };
  }
  if (at > new Date()) return { error: "The time can't be in the future." };
  const { error } = await supabase.rpc("add_attendance", {
    p_employee_id: text("employee_id"),
    p_kind: text("kind"),
    p_happened_at: at.toISOString(),
    p_location_id: text("location_id"),
    p_reason: text("reason"),
  });
  if (error) return { error: "Couldn't add the record. Please try again." };
  revalidatePath("/attendance");
  revalidatePath("/reports");
  return { ok: "Record added." };
}

export async function cancelRecord(id: string, reason: string): Promise<string | null> {
  const { supabase } = await requireHr();
  if (!reason.trim()) return "A reason is needed.";
  const { error } = await supabase.rpc("void_attendance", { p_id: id, p_reason: reason.trim() });
  if (error) return "Couldn't cancel the record. Please try again.";
  revalidatePath("/attendance");
  revalidatePath("/reports");
  return null;
}
