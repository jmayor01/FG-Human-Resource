import { EmployeeForm } from "@/components/EmployeeForm";
import { Shell } from "@/components/Shell";
import { requireStaff } from "@/lib/supabase";

export default async function NewEmployeePage() {
  const { supabase, staff } = await requireStaff();
  const { data, error } = await supabase.from("locations").select("id, name").order("name");
  if (error) throw error;
  return (
    <Shell staff={staff}>
      <h1>Register employee</h1>
      <EmployeeForm locations={data} />
    </Shell>
  );
}
