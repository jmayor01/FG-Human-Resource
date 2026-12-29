import Link from "next/link";
import { Tapped } from "@/components/Tapped";
import { signOut } from "@/app/login/actions";
import { isHr, type Staff } from "@/lib/roles";

export function Shell({ staff, children }: { staff: Staff; children: React.ReactNode }) {
  return (
    <>
      <header className="bar">
        <Link href="/"><strong>FG Human Resource</strong><Tapped /></Link>
        <Link href="/">Employees<Tapped /></Link>
        <Link href="/attendance">Attendance<Tapped /></Link>
        <Link href="/reports">Reports<Tapped /></Link>
        {isHr(staff.role) && (
          <>
            <Link href="/stores">Stores<Tapped /></Link>
            <Link href="/users">Users<Tapped /></Link>
          </>
        )}
        <Link href="/profile">My profile<Tapped /></Link>
        <form action={signOut}><button>Sign out</button></form>
      </header>
      <main>{children}</main>
    </>
  );
}
