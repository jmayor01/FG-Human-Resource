import { requireStaff } from "@/lib/supabase";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireStaff();
  const { id } = await params;
  const { data } = await supabase.from("attendance_photos").select("jpeg").eq("attendance_id", id).maybeSingle<{ jpeg: string }>();
  if (!data) return new Response("Not found", { status: 404 });
  // The database sends the bytes as \x followed by hex.
  return new Response(Buffer.from(data.jpeg.slice(2), "hex"), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" },
  });
}
