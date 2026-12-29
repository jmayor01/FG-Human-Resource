import Link from "next/link";
import { signOut } from "@/app/login/actions";

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="bar">
        <Link href="/"><strong>FG Human Resource</strong></Link>
        <Link href="/attendance">Attendance</Link>
        <Link href="/locations">Locations</Link>
        <Link href="/devices">Devices</Link>
        <form action={signOut}><button>Sign out</button></form>
      </header>
      <main>{children}</main>
    </>
  );
}
