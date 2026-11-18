import "server-only";

import { z } from "zod";
import type { createClient } from "@/lib/supabase/server";

type Database = Awaited<ReturnType<typeof createClient>>;

const nonnegativeInteger = z.number().int().nonnegative();
const overviewSchema = z.object({
  upcoming: z.array(z.object({
    id: z.number().int().positive(),
    event_date: z.iso.date(),
    starts_at: z.string().nullable(),
    occasion: z.string(),
    venue: z.string(),
    operational_status: z.enum(["pending", "confirmed"]),
    agreed_price_cop: nonnegativeInteger,
    client: z.object({ name: z.string() }).nullable(),
  })).max(4),
  eventsThisMonth: nonnegativeInteger,
  contractedThisMonthCop: nonnegativeInteger,
  customerPendingCop: nonnegativeInteger,
  memberPendingCop: nonnegativeInteger,
  expensePendingCop: nonnegativeInteger,
  performedWithBalanceCount: nonnegativeInteger,
  performedPendingCop: nonnegativeInteger,
});

export async function getHomeOverview(db: Database, bandId: number, today: string) {
  const { data, error } = await db.rpc("get_home_overview", { requested_band_id: bandId, requested_on: today });
  const overview = overviewSchema.safeParse(data);
  if (error || !overview.success) throw new Error("No se pudieron consultar los datos de Inicio.");
  return overview.data;
}
