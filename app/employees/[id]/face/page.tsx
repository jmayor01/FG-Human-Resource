import { notFound } from "next/navigation";
import { FaceEnrollment } from "@/components/FaceEnrollment";
import { Shell } from "@/components/Shell";
import { requireStaff } from "@/lib/supabase";

export default async function FacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, staff } = await requireStaff();
  const { data, error } = await supabase.from("employees")
    .select("id, first_name, last_name").eq("id", id).eq("status", "active").maybeSingle();
  if (error?.code === "22P02" || (!error && !data)) notFound();
  if (error) throw error;
  return (
    <Shell staff={staff}>
      <h1>Register face: {data!.first_name} {data!.last_name}</h1>
      <FaceEnrollment employeeId={data!.id} />
    </Shell>
  );
}
