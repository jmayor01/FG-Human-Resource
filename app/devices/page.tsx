import Link from "next/link";
import { Shell } from "@/components/Shell";
import { requireHr } from "@/lib/supabase";
import { manilaTime } from "@/lib/time";
import { DisconnectButton, SetUpForm } from "./DeviceForms";

export default async function DevicesPage() {
  const { supabase, staff } = await requireHr();
  const [devices, locations] = await Promise.all([
    supabase.from("kiosks").select("id, name, last_seen_at, locations(name)").is("revoked_at", null).order("created_at"),
    supabase.from("locations").select("id, name").order("name"),
  ]);
  const error = devices.error ?? locations.error;
  if (error) throw error;
  return (
    <Shell staff={staff}>
      <h1>Devices</h1>
      {devices.data!.length > 0 && (
        <ul className="list">
          {devices.data!.map((t) => (
            <li key={t.id}>
              <div className="row between">
                <span>
                  <strong>{(t.locations as unknown as { name: string }).name}</strong> · {t.name}<br />
                  <span className="muted">{t.last_seen_at ? `Last opened ${manilaTime(t.last_seen_at)}` : "Not opened yet"}</span>
                </span>
                <DisconnectButton id={t.id} name={t.name} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {locations.data!.length > 0
        ? <SetUpForm locations={locations.data!} />
        : <p className="card"><span><Link href="/locations">Add your locations</Link> before setting up a device.</span></p>}
    </Shell>
  );
}
