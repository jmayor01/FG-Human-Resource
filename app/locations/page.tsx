import { Shell } from "@/components/Shell";
import { requireHr } from "@/lib/supabase";
import { LocationForm } from "./LocationForm";

export default async function LocationsPage() {
  const { supabase, staff } = await requireHr();
  const { data, error } = await supabase.from("locations").select("id, name").order("name");
  if (error) throw error;
  return (
    <Shell staff={staff}>
      <h1>Locations</h1>
      {data.length > 0 && (
        <ul className="list">{data.map((l) => <li key={l.id}><div>{l.name}</div></li>)}</ul>
      )}
      <LocationForm />
    </Shell>
  );
}
