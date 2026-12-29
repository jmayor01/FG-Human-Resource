import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Kiosk } from "@/components/Kiosk";
import { createClient, KIOSK_COOKIE } from "@/lib/supabase";

export default async function KioskPage() {
  const token = (await cookies()).get(KIOSK_COOKIE)?.value;
  // The app opens here. A phone that isn't a store's device goes on to the staff pages.
  if (!token) redirect("/");
  const supabase = await createClient();
  const [{ data, error }, { data: login }] = await Promise.all([
    supabase.rpc("kiosk_info", { p_token: token }), supabase.auth.getClaims(),
  ]);
  if (error) throw error;
  if (!data) {
    return (
      <main className="narrow">
        <h1>This device isn&apos;t set up</h1>
        <p>Someone from HR needs to sign in and choose its store under Stores.</p>
        <Link className="btn" href="/login">Staff sign in</Link>
      </main>
    );
  }
  return <Kiosk location={data.location} staffSignedIn={!!login} />;
}
