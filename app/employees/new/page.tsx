import Link from "next/link";
import { EmployeeForm } from "@/components/EmployeeForm";
import { Shell } from "@/components/Shell";
import { requireHr } from "@/lib/supabase";

export default async function NewEmployeePage() {
  const supabase = await requireHr();
  const { data, error } = await supabase.from("locations").select("id, name").order("name");
  if (error) throw error;
  return (
    <Shell>
      <h1>Register employee</h1>
      {data.length === 0
        ? <p className="card"><span>Every employee needs a location. <Link href="/locations">Add your locations</Link> first.</span></p>
        : <EmployeeForm locations={data} />}
    </Shell>
  );
}
