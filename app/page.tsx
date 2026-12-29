import Link from "next/link";
import { Shell } from "@/components/Shell";
import { requireStaff } from "@/lib/supabase";

export default async function EmployeesPage() {
  const { supabase, staff } = await requireStaff();
  const { data, error } = await supabase
    .from("employees")
    .select("id, employee_no, first_name, last_name, status, locations(name), face_templates(id)")
    .order("status").order("last_name").order("first_name");
  if (error) throw error;

  return (
    <Shell staff={staff}>
      <div className="row between">
        <h1>Employees</h1>
        <Link className="btn" href="/employees/new">Register employee</Link>
      </div>
      {data.length === 0 ? (
        <p className="card">No employees yet. Register your first employee to get started.</p>
      ) : (
        <ul className="list">
          {data.map((e) => (
            <li key={e.id}>
              <Link href={`/employees/${e.id}`}>
                <span>
                  <strong>{e.last_name}, {e.first_name}</strong><br />
                  <span className="muted">
                    {[e.employee_no, (e.locations as unknown as { name: string } | null)?.name].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {e.status === "inactive" ? <span className="tag">Inactive</span>
                  : e.face_templates.length > 0 ? <span className="tag good">Face registered</span>
                  : <span className="tag">No face yet</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
