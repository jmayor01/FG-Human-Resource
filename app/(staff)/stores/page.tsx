import { cookies } from "next/headers";
import { KIOSK_COOKIE, requireHr } from "@/lib/supabase";
import { manilaTime } from "@/lib/time";
import { AddStoreForm, DisconnectButton, UseHereButton } from "./StoreForms";

export default async function StoresPage() {
  const { supabase } = await requireHr();
  const token = (await cookies()).get(KIOSK_COOKIE)?.value;
  const [stores, devices, here] = await Promise.all([
    supabase.from("locations").select("id, name").order("name"),
    supabase.from("kiosks").select("id, name, location_id, created_at, last_seen_at").is("revoked_at", null).order("created_at"),
    token ? supabase.rpc("kiosk_info", { p_token: token }) : null,
  ]);
  const error = stores.error ?? devices.error;
  if (error) throw error;
  return (
    <>
      <h1>Stores</h1>
      <p className="muted">To take attendance at a store, open this page on the phone or tablet that stays there and tap <strong>Use this phone here</strong>.</p>
      {stores.data!.map((store) => {
        const own = devices.data!.filter((d) => d.location_id === store.id);
        return (
          <section className="card" key={store.id}>
            <h2>{store.name}</h2>
            {own.length === 0 && <p className="muted">No attendance device yet.</p>}
            {own.map((d) => (
              <div className="row between" key={d.id}>
                <span>
                  <strong>{d.name}{d.id === here?.data?.id && " (this one)"}</strong><br />
                  <span className="muted">Last opened {manilaTime(d.last_seen_at ?? d.created_at)}</span>
                </span>
                <DisconnectButton id={d.id} store={store.name} />
              </div>
            ))}
            {!own.some((d) => d.id === here?.data?.id) && <UseHereButton id={store.id} store={store.name} />}
          </section>
        );
      })}
      <AddStoreForm />
    </>
  );
}
