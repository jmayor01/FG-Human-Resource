import Link from "next/link";
import { Disclosure } from "@/components/Disclosure";
import { canCreate, ROLE_NAME, type Role } from "@/lib/roles";
import { requireHr } from "@/lib/supabase";
import { CreateUserForm, UserButtons } from "./UserForms";

export default async function UsersPage() {
  const { supabase, staff } = await requireHr();
  const { data, error } = await supabase.from("staff")
    .select("user_id, full_name, role, disabled_at, must_change_password").order("created_at")
    .overrideTypes<{ user_id: string; full_name: string; role: Role; disabled_at: string | null; must_change_password: boolean }[], { merge: false }>();
  if (error) throw error;
  const roles = canCreate(staff.role);
  return (
    <>
      <h1>Users</h1>
      <p className="muted">People who can sign in. Employees who only record attendance don&apos;t need a user:
        add them under <Link href="/employees">Employees</Link>.</p>
      <div className="split">
      <ul className="list">
        {data.map((u) => {
          const name = u.full_name || ROLE_NAME[u.role];
          return (
            <li key={u.user_id}>
              <div className="stack">
                <div className="row between">
                  <strong>{name}{u.user_id === staff.user_id && " (you)"}</strong>
                  <span className={u.disabled_at ? "tag warn" : "tag"}>{ROLE_NAME[u.role]}{u.disabled_at && " · Off"}</span>
                </div>
                {u.must_change_password && !u.disabled_at && <span className="muted">Has not set a password yet</span>}
                {roles.includes(u.role) && u.user_id !== staff.user_id && <UserButtons id={u.user_id} name={name} enabled={!u.disabled_at} />}
              </div>
            </li>
          );
        })}
      </ul>
      <aside><Disclosure label="Create a user" defaultOpen={data.length === 1}><CreateUserForm roles={roles} /></Disclosure></aside>
      </div>
    </>
  );
}
