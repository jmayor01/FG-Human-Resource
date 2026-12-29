import Link from "next/link";
import { cookies } from "next/headers";
import { KIOSK_COOKIE } from "@/lib/supabase";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  const isKiosk = (await cookies()).has(KIOSK_COOKIE);
  return (
    <main className="narrow">
      <h1>FG Human Resource</h1>
      <LoginForm />
      {isKiosk && <Link className="btn plain" href="/kiosk">Back to attendance</Link>}
    </main>
  );
}
