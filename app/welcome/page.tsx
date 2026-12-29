import type { Metadata } from "next";
import Link from "next/link";
import { findSetup } from "@/lib/setup";
import { WelcomeForm } from "./WelcomeForm";

// The address holds the link's secret, so it must not travel to other pages.
export const metadata: Metadata = { title: "Set your password", referrer: "no-referrer", robots: { index: false } };

/** Opened from the email to a new user. Opening it changes nothing, because mail programs open links to check them. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ u?: string; t?: string }> }) {
  const { u, t } = await searchParams;
  const user = await findSetup(String(u ?? ""), String(t ?? ""));
  return (
    <main className="narrow">
      <div className="welcome">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon.svg" alt="" width={72} height={72} />
        <h1>{user ? "Set your password" : "This link no longer works"}</h1>
        {user && <p className="muted">You sign in with <strong>{user.email}</strong></p>}
      </div>
      {user ? <WelcomeForm userId={user.id} token={String(t)} email={user.email!} /> : (
        <section className="card">
          <p>It was already used, or it is too old. If you have set your password, sign in with it. If not, ask the person who created your account to email you a new link.</p>
          <Link className="btn" href="/login">Go to sign in</Link>
        </section>
      )}
    </main>
  );
}
