import Link from "next/link";
import { EmployeeList } from "@/components/EmployeeList";
import { Icon } from "@/components/Icon";
import { Tapped } from "@/components/Tapped";
import { requireStaff } from "@/lib/supabase";

export default async function EmployeesPage() {
  const { supabase } = await requireStaff();
  const { data, error } = await supabase
    .from("employees")
    .select("id, employee_no, first_name, last_name, position, status, locations(name), face_templates(id)")
    .order("last_name").order("first_name");
  if (error) throw error;

  return (
    <>
      <div className="row between">
        <h1>Employees</h1>
        <Link className="btn main" href="/employees/new"><Icon name="plus" />Register employee<Tapped /></Link>
      </div>
      {data.length === 0 ? (
        <section className="card empty">
          <Icon name="people" />
          <h2>No employees yet</h2>
          <p className="muted">Tap Register employee, type their name, then scan their face. After that they can time in.</p>
        </section>
      ) : (
        <EmployeeList employees={data.map((e) => ({
          id: e.id, no: e.employee_no, position: e.position, first: e.first_name, last: e.last_name, active: e.status === "active",
          store: (e.locations as unknown as { name: string } | null)?.name ?? null, face: e.face_templates.length > 0,
        }))} />
      )}
    </>
  );
}
