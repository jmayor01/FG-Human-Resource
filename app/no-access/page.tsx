import { signOut } from "@/app/login/actions";

export default function NoAccessPage() {
  return (
    <main className="narrow">
      <h1>No access</h1>
      <p>This account can&apos;t use the app, or was turned off. Ask HR, or sign in with another account.</p>
      <form action={signOut}><button className="btn">Sign out</button></form>
    </main>
  );
}
