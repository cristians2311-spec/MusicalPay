import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Database = Awaited<ReturnType<typeof createClient>>;
type EventRow = { id: number; agreed_price_cop: number };
type ParticipationRow = { id: number; event_id: number; member_id: number; agreed_fee_cop: number; member: { name: string } | null };

const pageSize = 500;

export function isStatisticsMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value) && !value.startsWith("0000-");
}

async function readPages<Row extends { id: number }>(load: (after: number) => PromiseLike<{ data: Row[] | null; error: unknown }>) {
  const rows: Row[] = [];
  let after = 0;
  for (;;) {
    const { data, error } = await load(after);
    if (error || !data) throw new Error("No se pudieron consultar las estadísticas.");
    rows.push(...data);
    if (data.length < pageSize) return rows;
    after = data[data.length - 1].id;
  }
}

export async function getMonthlyStatistics(db: Database, bandId: number, month: string) {
  const first = `${month}-01`;
  const end = new Date(`${first}T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const last = end.toISOString().slice(0, 10);
  const [events, participations] = await Promise.all([
    readPages<EventRow>((after) => db.from("events").select("id,agreed_price_cop")
      .eq("band_id", bandId).eq("operational_status", "performed").gte("event_date", first).lte("event_date", last)
      .gt("id", after).order("id").limit(pageSize)),
    readPages<ParticipationRow>((after) => db.from("event_participations")
      .select("id,event_id,member_id,agreed_fee_cop,event:events!event_participations_event_band_fkey!inner(event_date),member:members!event_participations_member_band_fkey(name)")
      .eq("band_id", bandId).eq("participation_status", "performed").eq("event.operational_status", "performed")
      .gte("event.event_date", first).lte("event.event_date", last).gt("id", after).order("id").limit(pageSize)
      .overrideTypes<ParticipationRow[], { merge: false }>()),
  ]);

  const members = new Map<number, { memberId: number; name: string; events: Set<number>; value: number }>();
  for (const row of participations) {
    const member = members.get(row.member_id) ?? { memberId: row.member_id, name: row.member?.name ?? "Músico", events: new Set<number>(), value: 0 };
    member.events.add(row.event_id);
    member.value += Number(row.agreed_fee_cop);
    members.set(row.member_id, member);
  }
  return {
    eventCount: events.length,
    contractedCop: events.reduce((sum, row) => sum + Number(row.agreed_price_cop), 0),
    members: [...members.values()].sort((a, b) => a.name.localeCompare(b.name, "es-CO") || a.memberId - b.memberId),
  };
}
