import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteFaceButton } from "@/components/DeleteFaceButton";
import { EmployeeForm } from "@/components/EmployeeForm";
import { manilaTime } from "@/lib/time";
import { requireStaff } from "@/lib/supabase";

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireStaff();
  const [employee, locations, consents] = await Promise.all([
    supabase.from("employees")
      .select("id, employee_no, first_name, last_name, department, position, date_hired, location_id, status")
      .eq("id", id).maybeSingle(),
    supabase.from("locations").select("id, name").order("name"),
    supabase.from("biometric_consents").select("id, signed_name, notice_version, consented_at, withdrawn_at")
      .eq("employee_id", id).order("consented_at", { ascending: false }),
  ]);
  if (employee.error?.code === "22P02") notFound(); // not a valid id
  const error = employee.error ?? locations.error ?? consents.error;
  if (error) throw error;
  const e = employee.data;
  if (!e) notFound();
  const active = consents.data!.find((c) => !c.withdrawn_at);

  return (
    <>
      <h1>{e.first_name} {e.last_name}</h1>
      <section className="card">
        <div className="row between">
          <h2>Face for attendance</h2>
          {active ? <span className="tag good">Registered</span> : <span className="tag">Not registered</span>}
        </div>
        {active && (
          <dl>
            <dt>Consent given by</dt><dd>{active.signed_name}</dd>
            <dt>Date</dt><dd>{manilaTime(active.consented_at)}</dd>
            <dt>Notice version</dt><dd>{active.notice_version}</dd>
          </dl>
        )}
        {!active && consents.data![0] && (
          <p className="muted">Face data deleted on {manilaTime(consents.data![0].withdrawn_at!)}.</p>
        )}
        <div className="row">
          {e.status === "active" && (
            <Link className={active ? "btn plain" : "btn"} href={`/employees/${e.id}/face`}>
              {active ? "Scan face again" : "Register face"}
            </Link>
          )}
          {e.status === "active" && active && (
            <Link className="btn plain" href={`/employees/${e.id}/face?add=1`}>Add scan from this phone</Link>
          )}
          {active && <DeleteFaceButton employeeId={e.id} />}
        </div>
      </section>
      <h2>Details</h2>
      <EmployeeForm id={e.id} locations={locations.data!} initial={e} />
    </>
  );
}
