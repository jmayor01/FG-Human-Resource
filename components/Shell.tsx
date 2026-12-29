import Link from "next/link";
import { signOut } from "@/app/login/actions";
import { isHr, type Staff } from "@/lib/roles";

export function Shell({ staff, children }: { staff: Staff; children: React.ReactNode }) {
  return (
    <>
      <header className="bar">
        <Link href="/"><strong>FG Human Resource</strong></Link>
        <Link href="/attendance">Attendance</Link>
        {isHr(staff.role) && (
          <>
            <Link href="/locations">Locations</Link>
            <Link href="/devices">Devices</Link>
            <Link href="/users">Users</Link>
          </>
        )}
        <Link href="/profile">My profile</Link>
        <form action={signOut}><button>Sign out</button></form>
      </header>
      <main>{children}</main>
    </>
  );
}
