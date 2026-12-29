import { EmployeeForm } from "@/components/EmployeeForm";
import { Steps } from "@/components/Steps";
import { requireStaff } from "@/lib/supabase";

/** One more than the highest number in use, written the same way: 009 gives 010. */
function nextNumber(used: string[]) {
  const numbers = used.filter((no) => /^\d{1,9}$/.test(no));
  if (numbers.length === 0) return used.length === 0 ? "001" : "";
  const highest = numbers.reduce((a, b) => (Number(b) > Number(a) ? b : a));
  return String(Number(highest) + 1).padStart(highest.length, "0");
}

export default async function NewEmployeePage() {
  const { supabase } = await requireStaff();
  const [locations, employees] = await Promise.all([
    supabase.from("locations").select("id, name").is("deleted_at", null).order("name"),
    supabase.from("employees").select("employee_no"),
  ]);
  const error = locations.error ?? employees.error;
  if (error) throw error;
  return (
    <>
      <h1>Register employee</h1>
      <Steps now={1} />
      <EmployeeForm locations={locations.data!} initial={{ employee_no: nextNumber(employees.data!.map((e) => e.employee_no)) }} />
    </>
  );
}
