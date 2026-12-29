import type { SupabaseClient } from "@supabase/supabase-js";

export type Store = { id: string; name: string };

/** Every store that isn't deleted, and the one asked for in the address. Without one, or with an unknown one, all are shown. */
export async function getStores(supabase: SupabaseClient, asked?: string | null) {
  const { data, error } = await supabase.from("locations").select("id, name").is("deleted_at", null).order("name").returns<Store[]>();
  if (error) throw error;
  return { stores: data, store: data.find((s) => s.id === asked) };
}
