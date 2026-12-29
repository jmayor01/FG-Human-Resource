"use server";
import { revalidatePath } from "next/cache";
import { authAdmin, temporaryPassword } from "@/lib/admin";
import { emailNewUser, type Emailed } from "@/lib/email";
import { canCreate, type Role } from "@/lib/roles";
import { requireHr } from "@/lib/supabase";

export type UserResult = { error?: string; email?: string; password?: string; emailed?: Emailed } | null;

export async function createUser(_: UserResult, form: FormData): Promise<UserResult> {
  const { supabase, staff } = await requireHr();
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = String(form.get("role") ?? "") as Role;
  if (!name || !email) return { error: "Enter a name and an email." };
  if (!canCreate(staff.role).includes(role)) return { error: "You can't create a user with that role." };

  const password = temporaryPassword();
  const admin = authAdmin();
  const { data, error } = await admin.createUser({ email, password, email_confirm: true });
  if (error) {
    if (error.code === "email_exists") return { error: `${email} already has an account.` };
    if (error.code === "validation_failed" || error.code === "email_address_invalid") return { error: "That email address isn't valid." };
    console.error("createUser", error.code, error.message);
    return { error: "Couldn't create the user. Please try again." };
  }
  // The database checks again that this person may give out this role.
  const added = await supabase.rpc("add_staff", { p_user_id: data.user.id, p_full_name: name, p_role: role });
  if (added.error) {
    await admin.deleteUser(data.user.id);
    return { error: "Couldn't create the user. Please try again." };
  }
  const emailed = await emailNewUser({ email, name, role }, staff.full_name);
  revalidatePath("/users");
  return { email, password, emailed };
}

export async function resetPassword(userId: string): Promise<UserResult> {
  const { supabase } = await requireHr();
  const allowed = await supabase.rpc("require_password_change", { p_user_id: userId });
  if (allowed.error) return { error: "You can't reset this user's password." };
  const password = temporaryPassword();
  const { data, error } = await authAdmin().updateUserById(userId, { password });
  if (error) return { error: "Couldn't reset the password. Please try again." };
  return { email: data.user.email, password };
}

export async function setEnabled(userId: string, enabled: boolean): Promise<UserResult> {
  const { supabase } = await requireHr();
  const { error } = await supabase.rpc("set_staff_enabled", { p_user_id: userId, p_enabled: enabled });
  if (error) return { error: "You can't change this user." };
  revalidatePath("/users");
  return null;
}
