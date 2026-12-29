import Link from "next/link";
import { cookies } from "next/headers";
import { KIOSK_COOKIE } from "@/lib/supabase";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  const isKiosk = (await cookies()).has(KIOSK_COOKIE);
  return (
    <main className="narrow">
      <div className="welcome">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={72} height={72} />
        <h1>FG Human Resource</h1>
        <p className="muted">Sign in to manage employees and attendance.</p>
      </div>
      <LoginForm />
      {isKiosk && <Link className="btn plain" href="/kiosk">Back to attendance</Link>}
    </main>
  );
}
