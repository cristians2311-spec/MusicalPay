import "server-only";

import { movementCursorFilter, movementPageSize, toMovementPage, type MovementCursor } from "@/lib/movement-history";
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

const readPageSize = 500;

async function readPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += readPageSize) {
    const { data, error } = await page(offset, offset + readPageSize - 1);
    if (error || !data) throw new Error("No se pudieron consultar los cobros.");
    rows.push(...data);
    if (data.length < readPageSize) return rows;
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

export async function getCollectionTotals(db: Database, bandId: number) {
  const page = async (from: number, to: number) => {
    const { data, error } = await db.rpc("get_collection_totals_by_event", { requested_band_id: bandId })
      .order("event_id").range(from, to).overrideTypes<CollectionAmount[], { merge: false }>();
    return { data: Array.isArray(data) ? data : null, error };
  };
  const first = await page(0, readPageSize - 1);
  if (first.error?.code === "PGRST202") return getCollectionAmounts(db, bandId);
  return readPages<CollectionAmount>((from, to) => from === 0 ? Promise.resolve(first) : page(from, to));
}

export async function getCollectionHistory(db: Database, bandId: number, cursor: MovementCursor | null) {
  const ascending = cursor?.direction === "newer";
  const query = db.from("collections")
    .select("id,event_id,collection_number,amount_cop,received_on,reference,method:payment_methods!collections_method_band_fkey(name),event:events!collections_event_band_fkey(event_number,occasion,operational_status,client:clients!events_client_band_fkey(name))")
    .eq("band_id", bandId);
  const filtered = cursor
    ? query.filter("received_on", ascending ? "gte" : "lte", cursor.date).or(movementCursorFilter("received_on", cursor))
    : query;
  const { data, error } = await filtered.order("received_on", { ascending }).order("id", { ascending })
    .limit(movementPageSize + 1).overrideTypes<CollectionHistoryRow[], { merge: false }>();
  if (error || !data) throw new Error("No se pudo consultar el historial de cobros.");
  return toMovementPage(data, cursor, (row) => row.received_on);
}

export async function getActiveCollectionMethods(db: Database, bandId: number): Promise<CollectionMethod[]> {
  const { data, error } = await db.from("payment_methods").select("id,name").eq("band_id", bandId)
    .eq("is_active", true).order("sort_order").order("name");
  if (error) throw new Error("No se pudieron consultar los medios de pago.");
  return data ?? [];
}
