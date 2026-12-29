"use server";
import { revalidatePath } from "next/cache";
import { adminReady, authAdmin, temporaryPassword } from "@/lib/admin";
import { emailReady, emailSetupLink, type Emailed } from "@/lib/email";
import { canCreate, type Role } from "@/lib/roles";
import { newSetup, NO_SETUP } from "@/lib/setup";
import { requireHr } from "@/lib/supabase";

/** The password is only given when no email with a link went out. */
export type UserResult = { error?: string; email?: string; password?: string; emailed?: Emailed } | null;

export async function createUser(_: UserResult, form: FormData): Promise<UserResult> {
  const { supabase, staff } = await requireHr();
  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = String(form.get("role") ?? "") as Role;
  if (!name || !email) return { error: "Enter a name and an email." };
  if (!canCreate(staff.role).includes(role)) return { error: "You can't create a user with that role." };

  if (!adminReady()) return { error: "Users can't be created yet, because SUPABASE_SECRET_KEY is missing in Vercel." };
  const password = temporaryPassword();
  const { token, app_metadata } = newSetup();
  const admin = authAdmin();
  const { data, error } = await admin.createUser({ email, password, email_confirm: true, app_metadata });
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
  const emailed = await emailSetupLink({ id: data.user.id, email, name, role }, token, staff.full_name, true);
  revalidatePath("/users");
  return emailed === "sent" ? { email, emailed } : { email, password, emailed };
}

export async function resetPassword(userId: string): Promise<UserResult> {
  const { supabase } = await requireHr();
  const allowed = await supabase.rpc("require_password_change", { p_user_id: userId });
  if (allowed.error) return { error: "You can't reset this user's password." };
  const password = temporaryPassword();
  const { data, error } = await authAdmin().updateUserById(userId, { password, app_metadata: NO_SETUP });
  if (error) return { error: "Couldn't reset the password. Please try again." };
  revalidatePath("/users");
  return { email: data.user.email, password };
}

/** Emails another link, when the first one got lost or is too old. */
export async function sendLink(userId: string): Promise<UserResult> {
  const { supabase, staff } = await requireHr();
  if (!emailReady()) return { error: "Email is not set up yet. Use Reset password instead." };
  // Also checks that this person may do it.
  const allowed = await supabase.rpc("require_password_change", { p_user_id: userId });
  if (allowed.error) return { error: "You can't send this user a link." };
  const user = await supabase.from("staff").select("full_name, role").eq("user_id", userId).single<{ full_name: string; role: Role }>();
  const { token, app_metadata } = newSetup();
  const { data, error } = await authAdmin().updateUserById(userId, { app_metadata });
  if (user.error || error) return { error: "Couldn't send the link. Please try again." };
  const email = data.user.email!;
  const emailed = await emailSetupLink({ id: userId, email, name: user.data.full_name, role: user.data.role }, token, staff.full_name, false);
  revalidatePath("/users");
  return emailed === "sent" ? { email, emailed } : { error: "The email could not be sent. Use Reset password instead." };
}

export async function setEnabled(userId: string, enabled: boolean): Promise<UserResult> {
  const { supabase } = await requireHr();
  const { error } = await supabase.rpc("set_staff_enabled", { p_user_id: userId, p_enabled: enabled });
  if (error) return { error: "You can't change this user." };
  revalidatePath("/users");
  return null;
}
