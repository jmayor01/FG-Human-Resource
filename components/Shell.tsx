"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { signOut } from "@/app/login/actions";
import { Icon, type IconName } from "@/components/Icon";
import { Tapped } from "@/components/Tapped";
import { isHr, ROLE_NAME, type Staff } from "@/lib/roles";

type Place = { href: string; name: string; icon: IconName; hr?: boolean; tab?: boolean };

const PLACES: Place[] = [
  { href: "/", name: "Employees", icon: "people", tab: true },
  { href: "/attendance", name: "Attendance", icon: "clock", tab: true },
  { href: "/reports", name: "Reports", icon: "report", tab: true },
  { href: "/payslips", name: "Payslips", icon: "money", hr: true },
  { href: "/holidays", name: "Holidays", icon: "calendar", hr: true },
  { href: "/stores", name: "Stores", icon: "store", hr: true },
  { href: "/users", name: "Users", icon: "key", hr: true },
  { href: "/profile", name: "My profile", icon: "user", tab: true },
];

/** Wide screens get a menu at the side. Phones get a menu button, and tabs for the pages used most. */
export function Shell({ staff, children }: { staff: Staff; children: React.ReactNode }) {
  const path = usePathname();
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => drawer.current?.close(), [path]);

  const isHere = (href: string) => (href === "/" ? path === "/" || path.startsWith("/employees") : path.startsWith(href));
  const link = ({ href, name, icon }: Place) => (
    // Tapping the page that is already open changes no address, so the menu closes on the tap too.
    <Link key={href} href={href} aria-current={isHere(href) ? "page" : undefined} onClick={() => isHere(href) && drawer.current?.close()}>
      <Icon name={icon} />{name}<Tapped />
    </Link>
  );
  const menu = (
    <>
      <nav aria-label="Main">{PLACES.filter((p) => !p.hr || isHr(staff.role)).map(link)}</nav>
      <div className="me">
        <span><strong>{staff.full_name || ROLE_NAME[staff.role]}</strong>{staff.full_name && <><br />{ROLE_NAME[staff.role]}</>}</span>
        <form action={signOut}><button><Icon name="out" />Sign out</button></form>
      </div>
    </>
  );

  return (
    <div className="shell">
      <header className="top">
        <button aria-label="Menu" onClick={() => drawer.current?.showModal()}><Icon name="menu" /></button>
        <Link href="/">FG Human Resource</Link>
      </header>
      <aside className="side"><strong className="brand">FG Human Resource</strong>{menu}</aside>
      <dialog ref={drawer} className="drawer" aria-label="Menu" onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}>
        <div>
          <div className="row between brand">
            <strong>FG Human Resource</strong>
            <button aria-label="Close menu" onClick={() => drawer.current?.close()}><Icon name="close" /></button>
          </div>
          {menu}
        </div>
      </dialog>
      <main>{children}</main>
      <nav className="tabs" aria-label="Most used">{PLACES.filter((p) => p.tab).map(link)}</nav>
    </div>
  );
}
