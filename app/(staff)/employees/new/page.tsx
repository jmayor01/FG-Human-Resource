import { EmployeeForm } from "@/components/EmployeeForm";
import { requireStaff } from "@/lib/supabase";

export default async function NewEmployeePage() {
  const { supabase } = await requireStaff();
  const { data, error } = await supabase.from("locations").select("id, name").order("name");
  if (error) throw error;
  return (
    <>
      <h1>Register employee</h1>
      <EmployeeForm locations={data} />
    </>
  );
}
