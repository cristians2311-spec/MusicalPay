import "server-only";

import type { createClient } from "@/lib/supabase/server";
import type { CollectionAmount, CollectionEventRow } from "./domain";

type Database = Awaited<ReturnType<typeof createClient>>;
export type CollectionMethod = { id: number; name: string };
type ScheduledCollectionEvent = CollectionEventRow & { starts_at: string | null };
type CollectionHistoryRow = CollectionAmount & {
  id: number;
  collection_number: number;
  received_on: string;
  reference: string | null;
  method: { name: string } | null;
  event: { event_number: number; occasion: string; operational_status: string; client: { name: string } | null } | null;
};

async function readPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const size = 500;
  const rows: T[] = [];
  for (let offset = 0; ; offset += size) {
    const { data, error } = await page(offset, offset + size - 1);
    if (error || !data) throw new Error("No se pudieron consultar los cobros.");
    rows.push(...data);
    if (data.length < size) return rows;
  }
}

export function getCollectionEvents(db: Database, bandId: number) {
  return readPages<ScheduledCollectionEvent>((from, to) => db.from("events")
    .select("id,event_number,client_id,occasion,venue,event_date,starts_at,operational_status,agreed_price_cop,client:clients!events_client_band_fkey(name)")
    .eq("band_id", bandId).neq("operational_status", "cancelled")
    .order("event_date").order("starts_at", { nullsFirst: false }).order("id").range(from, to)
    .overrideTypes<ScheduledCollectionEvent[], { merge: false }>());
}

export function getCollectionAmounts(db: Database, bandId: number) {
  return readPages<CollectionAmount>((from, to) => db.from("collections").select("event_id,amount_cop")
    .eq("band_id", bandId).order("id").range(from, to));
}

export function getCollectionHistory(db: Database, bandId: number) {
  return readPages<CollectionHistoryRow>((from, to) => db.from("collections")
    .select("id,event_id,collection_number,amount_cop,received_on,reference,method:payment_methods!collections_method_band_fkey(name),event:events!collections_event_band_fkey(event_number,occasion,operational_status,client:clients!events_client_band_fkey(name))")
    .eq("band_id", bandId).order("received_on", { ascending: false }).order("id", { ascending: false }).range(from, to)
    .overrideTypes<CollectionHistoryRow[], { merge: false }>());
}

export async function getActiveCollectionMethods(db: Database, bandId: number): Promise<CollectionMethod[]> {
  const { data, error } = await db.from("payment_methods").select("id,name").eq("band_id", bandId)
    .eq("is_active", true).order("sort_order").order("name");
  if (error) throw new Error("No se pudieron consultar los medios de pago.");
  return data ?? [];
}
