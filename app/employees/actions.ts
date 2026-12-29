"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CONSENT_VERSION } from "@/lib/consent";
import { EMBEDDING_SIZE, FACE_MODEL, type FaceSample } from "@/lib/face";
import { requireHr } from "@/lib/supabase";

export type FormResult = { error?: string; ok?: string } | null;
export type FormState = { error: string; values: Record<string, string>; sameName?: boolean } | null;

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
    location_id: text("location_id") || null,
  };
  const status = text("status") === "inactive" ? "inactive" : "active";
  const fail = (error: string, sameName = false): FormState => ({
    error,
    sameName,
    values: { ...Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v ?? ""])), status },
  });
  if (!row.employee_no || !row.first_name || !row.last_name) {
    return fail("Fill in the employee number and name.");
  }

  // Two people can share a name, so this only asks HR to be sure.
  if (!form.has("same_name_ok")) {
    const like = (name: string) => name.replace(/[\\%_]/g, "\\$&");
    let search = supabase.from("employees").select("employee_no")
      .ilike("first_name", like(row.first_name)).ilike("last_name", like(row.last_name)).limit(1);
    if (id) search = search.neq("id", id);
    const { data: found, error } = await search;
    if (error) return fail("Couldn't check for an existing record. Please try again.");
    if (found.length) {
      return fail(`${row.first_name} ${row.last_name} is already registered, with employee number ${found[0].employee_no}.`, true);
    }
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

export async function setPin(employeeId: string, _: FormResult, form: FormData): Promise<FormResult> {
  const supabase = await requireHr();
  const pin = String(form.get("pin") ?? "");
  if (!/^\d{4,6}$/.test(pin)) return { error: "Use 4 to 6 digits." };
  if (pin !== form.get("again")) return { error: "The two PINs don't match." };
  const { error } = await supabase.rpc("set_employee_pin", { p_employee_id: employeeId, p_pin: pin });
  if (error) return { error: "Couldn't save the PIN. Please try again." };
  revalidatePath(`/employees/${employeeId}`);
  return { ok: "PIN saved." };
}

export async function enrollFace(employeeId: string, signedName: string, samples: FaceSample[]): Promise<string | null> {
  const supabase = await requireHr();
  const valid = signedName.trim().length > 0 && Array.isArray(samples) && samples.every(
    (s) => Array.isArray(s.embedding) && s.embedding.length === EMBEDDING_SIZE && s.embedding.every(Number.isFinite),
  );
  if (!valid) return "The face scan was incomplete. Please scan again.";
  const { data, error } = await supabase.rpc("enroll_face", {
    p_employee_id: employeeId,
    p_notice_version: CONSENT_VERSION,
    p_signed_name: signedName.trim(),
    p_model: FACE_MODEL,
    p_samples: samples,
  });
  if (error) return "Couldn't save the face. Check the connection and try again.";
  if (data?.taken) return `This face is already registered to ${data.taken}. Nothing was saved.`;
  revalidatePath("/");
  revalidatePath(`/employees/${employeeId}`);
  return null;
}

export async function withdrawConsent(employeeId: string): Promise<string | null> {
  const supabase = await requireHr();
  const { error } = await supabase.rpc("withdraw_face_consent", { p_employee_id: employeeId });
  if (error) return "Couldn't delete the face data. Please try again.";
  revalidatePath("/");
  revalidatePath(`/employees/${employeeId}`);
  return null;
}
