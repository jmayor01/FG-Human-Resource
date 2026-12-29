import { notFound } from "next/navigation";
import { FaceEnrollment } from "@/components/FaceEnrollment";
import { Steps } from "@/components/Steps";
import { requireStaff } from "@/lib/supabase";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ add?: string }> };

export default async function FacePage({ params, searchParams }: Props) {
  const { id } = await params;
  const add = (await searchParams).add === "1";
  const { supabase } = await requireStaff();
  const { data, error } = await supabase.from("employees")
    .select("id, first_name, last_name").eq("id", id).eq("status", "active").maybeSingle();
  if (error?.code === "22P02" || (!error && !data)) notFound();
  if (error) throw error;
  return (
    <>
      <h1>{add ? "Add a scan" : "Register face"}: {data!.first_name} {data!.last_name}</h1>
      {!add && <Steps now={2} />}
      <FaceEnrollment employeeId={data!.id} add={add} />
    </>
  );
}
