import Link from "next/link";
import { cookies } from "next/headers";
import { Kiosk } from "@/components/Kiosk";
import { createClient, KIOSK_COOKIE } from "@/lib/supabase";

export default async function KioskPage() {
  const token = (await cookies()).get(KIOSK_COOKIE)?.value;
  let location: string | undefined;
  if (token) {
    const { data, error } = await (await createClient()).rpc("kiosk_info", { p_token: token });
    if (error) throw error;
    location = data?.location;
  }
  if (!location) {
    return (
      <main className="narrow">
        <h1>This device isn&apos;t set up</h1>
        <p>Someone from HR needs to sign in and choose its location under Devices.</p>
        <Link className="btn" href="/login">Staff sign in</Link>
      </main>
    );
  }
  return <Kiosk location={location} />;
}
