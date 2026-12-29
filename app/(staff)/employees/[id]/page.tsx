import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteFaceButton } from "@/components/DeleteFaceButton";
import { EmployeeForm } from "@/components/EmployeeForm";
import { Avatar, Icon } from "@/components/Icon";
import { PayCard } from "@/components/PayCard";
import { isHr } from "@/lib/roles";
import { manilaTime } from "@/lib/time";
import { requireStaff } from "@/lib/supabase";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> };

export default async function EmployeePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { done } = await searchParams;
  const { supabase, staff } = await requireStaff();
  const [employee, locations, consents] = await Promise.all([
    supabase.from("employees")
      .select("id, employee_no, first_name, last_name, department, position, date_hired, location_id, status")
      .eq("id", id).maybeSingle(),
    supabase.from("locations").select("id, name").is("deleted_at", null).order("name"),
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
      <Link className="backlink" href="/employees"><Icon name="back" />Employees</Link>
      <div className="row person">
        <Avatar first={e.first_name} last={e.last_name} />
        <div>
          <h1>{e.first_name} {e.last_name}</h1>
          <span className="muted">{[e.employee_no, e.position, e.status === "inactive" && "Inactive"].filter(Boolean).join(" · ")}</span>
        </div>
      </div>
      {active && (done === "face" || done === "added") && (
        <section className="success" role="status">
          <strong>{done === "added" ? "Scan added." : `All set. ${e.first_name} can now time in with their face.`}</strong>
          {done === "face" && <Link href="/employees/new">Register another employee</Link>}
        </section>
      )}
      <div className="split even">
      <aside>
      <section className="card">
        <div className="row between">
          <h2>Face for attendance</h2>
          {active ? <span className="tag good">Registered</span> : <span className="tag warn">Not registered</span>}
        </div>
        {!active && e.status === "active" && <p>{e.first_name} can&apos;t time in with their face until it is registered.</p>}
        {!active && consents.data![0] && (
          <p className="muted">Face data deleted on {manilaTime(consents.data![0].withdrawn_at!)}.</p>
        )}
        {e.status === "active" && !active && <Link className="btn" href={`/employees/${e.id}/face`}>Register face</Link>}
        {active && (
          <details className="more">
            <summary>Consent and scan options</summary>
            <dl>
              <dt>Consent given by</dt><dd>{active.signed_name}</dd>
              <dt>Date</dt><dd>{manilaTime(active.consented_at)}</dd>
              <dt>Notice version</dt><dd>{active.notice_version}</dd>
            </dl>
            <p className="muted">If a store&apos;s device often can&apos;t recognise {e.first_name}, open this page on that device and add a scan.</p>
            <div className="row">
              {e.status === "active" && (
                <>
                  <Link className="btn plain" href={`/employees/${e.id}/face?add=1`}>Add scan from this phone</Link>
                  <Link className="btn plain" href={`/employees/${e.id}/face`}>Scan face again</Link>
                </>
              )}
              <DeleteFaceButton employeeId={e.id} />
            </div>
          </details>
        )}
      </section>
      {isHr(staff.role) && <PayCard supabase={supabase} employeeId={e.id} dateHired={e.date_hired} />}
      </aside>
      <div className="stack">
        <h2>Details</h2>
        <EmployeeForm id={e.id} locations={locations.data!} initial={e} />
      </div>
      </div>
    </>
  );
}
