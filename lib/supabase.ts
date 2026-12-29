import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isHr, type Staff } from "./roles";

/** Holds the token of a device that HR has set up for attendance. */
export const KIOSK_COOKIE = "kiosk";

/** Where someone who is signed out belongs: the scan screen on an attendance device, else the login page. */
export async function signedOutPath() {
  return (await cookies()).has(KIOSK_COOKIE) ? "/kiosk" : "/login";
}

export async function createClient() {
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => store.getAll(),
        setAll: (list) => {
          try {
            list.forEach(({ name, value, options }) => store.set(name, value, options));
          } catch {
            // Pages cannot set cookies; proxy.ts refreshes the session instead.
          }
        },
      },
    },
  );
}

/** Returns the signed-in staff member, or sends anyone else away. */
export async function requireStaff({ allowTemporaryPassword = false } = {}) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(await signedOutPath());
  const { data: staff, error } = await supabase
    .from("staff").select("user_id, full_name, role, must_change_password")
    .eq("user_id", data.user.id).is("disabled_at", null).maybeSingle<Staff>();
  if (error) throw error;
  if (!staff) redirect("/no-access");
  if (staff.must_change_password && !allowTemporaryPassword) redirect("/profile");
  return { supabase, staff, email: data.user.email! };
}

/** For what only HR and super admins may do. */
export async function requireHr() {
  const session = await requireStaff();
  if (!isHr(session.staff.role)) redirect("/");
  return session;
}
