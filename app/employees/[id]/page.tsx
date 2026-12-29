import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteFaceButton } from "@/components/DeleteFaceButton";
import { EmployeeForm } from "@/components/EmployeeForm";
import { PinForm } from "@/components/PinForm";
import { Shell } from "@/components/Shell";
import { manilaTime } from "@/lib/time";
import { requireHr } from "@/lib/supabase";

export default async function EmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await requireHr();
  const [employee, locations, consents, pin] = await Promise.all([
    supabase.from("employees")
      .select("id, employee_no, first_name, last_name, department, position, date_hired, location_id, status")
      .eq("id", id).maybeSingle(),
    supabase.from("locations").select("id, name").order("name"),
    supabase.from("biometric_consents").select("id, signed_name, notice_version, consented_at, withdrawn_at")
      .eq("employee_id", id).order("consented_at", { ascending: false }),
    supabase.from("employee_pins").select("set_at").eq("employee_id", id).maybeSingle(),
  ]);
  if (employee.error?.code === "22P02") notFound(); // not a valid id
  const error = employee.error ?? locations.error ?? consents.error ?? pin.error;
  if (error) throw error;
  const e = employee.data;
  if (!e) notFound();
  const active = consents.data!.find((c) => !c.withdrawn_at);

  return (
    <Shell>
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
          {active && <DeleteFaceButton employeeId={e.id} />}
        </div>
      </section>
      {e.status === "active" && (
        <section className="card">
          <div className="row between">
            <h2>Backup PIN</h2>
            {pin.data ? <span className="tag good">Set</span> : <span className="tag">Not set</span>}
          </div>
          <p className="muted">
            For when the camera doesn&apos;t recognise this employee, or they don&apos;t use face scan.
            Let the employee type it themselves.
          </p>
          <PinForm employeeId={e.id} isSet={!!pin.data} />
        </section>
      )}
      <h2>Details</h2>
      <EmployeeForm id={e.id} locations={locations.data!} initial={e} />
    </Shell>
  );
}
