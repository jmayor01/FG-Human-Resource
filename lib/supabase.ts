import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { FORGET_COOKIE, keepFor } from "./remember";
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
            // Not has(): a cookie deleted in this same request still counts there.
            const forget = !!store.get(FORGET_COOKIE)?.value;
            list.forEach(({ name, value, options }) => store.set(name, value, keepFor(value, options, forget)));
          } catch {
            // Pages cannot set cookies; proxy.ts refreshes the session instead.
          }
        },
      },
    },
  );
}

/** Looks up who is signed in, once per page even when the layout and the page both ask. */
const getSession = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) redirect(await signedOutPath());
  // Asked together to save a trip. getUser() also notices a login that was ended elsewhere.
  const [{ data: auth }, { data: staff, error }] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("staff").select("user_id, full_name, role, must_change_password")
      .eq("user_id", data.claims.sub).is("disabled_at", null).maybeSingle<Staff>(),
  ]);
  if (!auth.user) redirect(await signedOutPath());
  if (error) throw error;
  if (!staff) redirect("/no-access");
  return { supabase, staff, email: auth.user.email! };
});

/** Returns the signed-in staff member, or sends anyone else away. */
export async function requireStaff({ allowTemporaryPassword = false } = {}) {
  const session = await getSession();
  if (session.staff.must_change_password && !allowTemporaryPassword) redirect("/profile");
  return session;
}

/** For what only HR and super admins may do. */
export async function requireHr() {
  const session = await requireStaff();
  if (!isHr(session.staff.role)) redirect("/");
  return session;
}
