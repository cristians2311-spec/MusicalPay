import "server-only";

import { z } from "zod";

import type { createClient } from "@/lib/supabase/server";

type Database = Awaited<ReturnType<typeof createClient>>;
type EventRow = { id: number; agreed_price_cop: number };
type ParticipationRow = { id: number; member_id: number; agreed_fee_cop: number; member: { name: string } | null };

const pageSize = 500;
const readError = "No se pudieron consultar las estadísticas.";
const retryDelayMs = 60_000;
let retryAggregateAt = 0;
const nonnegativeInteger = z.number().int().nonnegative();
const statisticsSchema = z.object({
  eventCount: nonnegativeInteger,
  contractedCop: nonnegativeInteger,
  members: z.array(z.object({
    memberId: z.number().int().positive(),
    name: z.string(),
    eventCount: z.number().int().positive(),
    contractedCop: nonnegativeInteger,
  })),
});
type MemberTotals = z.infer<typeof statisticsSchema>["members"][number];

export function isStatisticsMonth(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(?:0[1-9]|1[0-2])$/.test(value) && !value.startsWith("0000-");
}

async function* readPages<Row extends { id: number }>(load: (after: number) => PromiseLike<{ data: Row[] | null; error: unknown }>) {
  let after = 0;
  for (;;) {
    const { data, error } = await load(after);
    if (error || !data) throw new Error(readError);
    yield data;
    if (data.length < pageSize) return;
    after = data[data.length - 1].id;
  }
}

async function getEventTotals(db: Database, bandId: number, first: string, last: string) {
  const pages = readPages<EventRow>((after) => db.from("events").select("id,agreed_price_cop")
    .eq("band_id", bandId).eq("operational_status", "performed").gte("event_date", first).lte("event_date", last)
    .gt("id", after).order("id").limit(pageSize));
  let eventCount = 0;
  let contractedCop = 0;
  for await (const page of pages) {
    eventCount += page.length;
    contractedCop += page.reduce((sum, { agreed_price_cop }) => sum + Number(agreed_price_cop), 0);
  }
  return { eventCount, contractedCop };
}

async function getMemberTotals(db: Database, bandId: number, first: string, last: string) {
  const pages = readPages<ParticipationRow>((after) => db.from("event_participations")
    .select("id,member_id,agreed_fee_cop,event:events!event_participations_event_band_fkey!inner(),member:members!event_participations_member_band_fkey(name)")
    .eq("band_id", bandId).eq("participation_status", "performed").eq("event.operational_status", "performed")
    .gte("event.event_date", first).lte("event.event_date", last).gt("id", after).order("id").limit(pageSize)
    .overrideTypes<ParticipationRow[], { merge: false }>());
  const members = new Map<number, MemberTotals>();
  for await (const page of pages) {
    for (const row of page) {
      const memberId = Number(row.member_id);
      const member = members.get(memberId) ?? { memberId, name: row.member?.name ?? "Músico", eventCount: 0, contractedCop: 0 };
      // Each event has at most one participation for a given member.
      member.eventCount++;
      member.contractedCop += Number(row.agreed_fee_cop);
      members.set(memberId, member);
    }
  }
  return [...members.values()];
}

async function readStatisticsFromTables(db: Database, bandId: number, first: string) {
  const end = new Date(`${first}T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const last = end.toISOString().slice(0, 10);
  const [totals, members] = await Promise.all([
    getEventTotals(db, bandId, first, last),
    getMemberTotals(db, bandId, first, last),
  ]);
  return { ...totals, members };
}

async function readStatistics(db: Database, bandId: number, first: string) {
  if (Date.now() >= retryAggregateAt) {
    const { data, error } = await db.rpc("get_monthly_statistics", { requested_band_id: bandId, requested_month: first });
    if (!error) return data;
    if (error.code !== "PGRST202") throw new Error(readError);
    // Let older schemas serve reports without another failed request on every visit.
    retryAggregateAt = Date.now() + retryDelayMs;
  }
  return readStatisticsFromTables(db, bandId, first);
}

export async function getMonthlyStatistics(db: Database, bandId: number, month: string) {
  const result = statisticsSchema.safeParse(await readStatistics(db, bandId, `${month}-01`));
  if (!result.success) throw new Error(readError);
  result.data.members.sort((a, b) => a.name.localeCompare(b.name, "es-CO") || a.memberId - b.memberId);
  return result.data;
}
