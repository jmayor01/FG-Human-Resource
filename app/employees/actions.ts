"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CONSENT_VERSION } from "@/lib/consent";
import { EMBEDDING_SIZE, FACE_MODEL, type FaceSample } from "@/lib/face";
import { requireHr } from "@/lib/supabase";

export type FormState = { error: string; values: Record<string, string> } | null;

export async function saveEmployee(id: string | null, _: FormState, form: FormData): Promise<FormState> {
  const supabase = await requireHr();
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const row = {
    employee_no: text("employee_no"),
    first_name: text("first_name"),
    last_name: text("last_name"),
    department: text("department") || null,
    position: text("position") || null,
    date_hired: text("date_hired") || null,
    location_id: text("location_id"),
  };
  const status = text("status") === "inactive" ? "inactive" : "active";
  const fail = (error: string): FormState => ({
    error,
    values: { ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? ""])), status },
  });
  if (!row.employee_no || !row.first_name || !row.last_name || !row.location_id) {
    return fail("Fill in the employee number, name and location.");
  }

  const query = id
    ? supabase.from("employees").update({ ...row, status }).eq("id", id)
    : supabase.from("employees").insert(row);
  const { data, error } = await query.select("id").single();
  if (error) {
    return fail(error.code === "23505"
      ? `Employee number ${row.employee_no} is already used.`
      : "Couldn't save. Check the details and try again.");
  }
  revalidatePath("/");
  redirect(id ? `/employees/${id}` : `/employees/${data.id}/face`);
}

export async function enrollFace(employeeId: string, signedName: string, samples: FaceSample[]): Promise<string | null> {
  const supabase = await requireHr();
  const valid = signedName.trim().length > 0 && Array.isArray(samples) && samples.every(
    (s) => Array.isArray(s.embedding) && s.embedding.length === EMBEDDING_SIZE && s.embedding.every(Number.isFinite),
  );
  if (!valid) return "The face scan was incomplete. Please scan again.";
  const { error } = await supabase.rpc("enroll_face", {
    p_employee_id: employeeId,
    p_notice_version: CONSENT_VERSION,
    p_signed_name: signedName.trim(),
    p_model: FACE_MODEL,
    p_samples: samples,
  });
  if (error) return "Couldn't save the face. Check the connection and try again.";
  revalidatePath("/");
  redirect(`/employees/${employeeId}`);
}

export async function withdrawConsent(employeeId: string): Promise<string | null> {
  const supabase = await requireHr();
  const { error } = await supabase.rpc("withdraw_face_consent", { p_employee_id: employeeId });
  if (error) return "Couldn't delete the face data. Please try again.";
  revalidatePath("/");
  revalidatePath(`/employees/${employeeId}`);
  return null;
}
