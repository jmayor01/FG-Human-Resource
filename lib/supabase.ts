import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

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

/** Returns a database client, or sends anyone who is not HR away. */
export async function requireHr() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(await signedOutPath());
  const { data: hr, error } = await supabase
    .from("hr_users").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (error) throw error;
  if (!hr) redirect("/no-access");
  return supabase;
}
