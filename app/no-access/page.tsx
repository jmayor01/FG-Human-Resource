import { signOut } from "@/app/login/actions";

export default function NoAccessPage() {
  return (
    <main className="narrow">
      <h1>No HR access</h1>
      <p>This account isn&apos;t on the HR list. Ask your administrator to add it, or sign in with another account.</p>
      <form action={signOut}><button className="btn">Sign out</button></form>
    </main>
  );
}
