import { cookies } from "next/headers";
import { Disclosure } from "@/components/Disclosure";
import { KIOSK_COOKIE, requireHr } from "@/lib/supabase";
import { manilaTime } from "@/lib/time";
import { AddStoreForm, DeleteStoreButton, DisconnectButton, UseHereButton } from "./StoreForms";

export default async function StoresPage() {
  const { supabase } = await requireHr();
  const token = (await cookies()).get(KIOSK_COOKIE)?.value;
  const [stores, devices, here] = await Promise.all([
    supabase.from("locations").select("id, name").is("deleted_at", null).order("name"),
    supabase.from("kiosks").select("id, name, location_id, created_at, last_seen_at").is("revoked_at", null).order("created_at"),
    token ? supabase.rpc("kiosk_info", { p_token: token }) : null,
  ]);
  const error = stores.error ?? devices.error;
  if (error) throw error;
  return (
    <>
      <h1>Stores</h1>
      {stores.data!.length === 0 ? <p>Add your first store to start taking attendance.</p> : (
        <details className="card more">
          <summary>How to set up a store&apos;s phone, tablet or laptop</summary>
          <ol className="notice">
            <li>Open this page on the device that stays at the store.</li>
            <li>Tap <strong>Use this device here</strong> under that store.</li>
            <li>It opens on the face scan. Employees can now time in.</li>
          </ol>
        </details>
      )}
      <div className="cards">
      {stores.data!.map((store) => {
        const own = devices.data!.filter((d) => d.location_id === store.id);
        return (
          <section className="card" key={store.id}>
            <div className="row between">
              <h2>{store.name}</h2>
              {own.length > 0 ? <span className="tag good">Ready</span> : <span className="tag warn">No device yet</span>}
            </div>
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
            <DeleteStoreButton id={store.id} store={store.name} />
          </section>
        );
      })}
      </div>
      <Disclosure label="Add a store" defaultOpen={stores.data!.length === 0}><AddStoreForm /></Disclosure>
    </>
  );
}
