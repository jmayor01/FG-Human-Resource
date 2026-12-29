import { Shell } from "@/components/Shell";
import { ROLE_NAME } from "@/lib/roles";
import { requireStaff } from "@/lib/supabase";
import { OverridePin, PasswordForm } from "./ProfileForms";

export default async function ProfilePage() {
  const { staff, email } = await requireStaff({ allowTemporaryPassword: true });
  return (
    <Shell staff={staff}>
      <h1>{staff.full_name || "My profile"}</h1>
      <p>{ROLE_NAME[staff.role]} · {email}</p>
      {!staff.must_change_password && <OverridePin />}
      <PasswordForm temporary={staff.must_change_password} />
    </Shell>
  );
}
