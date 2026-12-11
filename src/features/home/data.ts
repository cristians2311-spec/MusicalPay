import "server-only";

import { z } from "zod";
import { getCollectionAmounts, getCollectionEvents } from "@/features/collections/data";
import { buildCollectionAccounts } from "@/features/collections/domain";
import { getMemberObligations, getPendingProviderBalance } from "@/features/payments/member-account-data";
import { toEventDebt } from "@/features/payments/member-accounts";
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

async function readOverviewFromTables(db: Database, bandId: number, today: string) {
  const [events, collections, obligations, expensePendingCop] = await Promise.all([
    getCollectionEvents(db, bandId),
    getCollectionAmounts(db, bandId),
    getMemberObligations(db, bandId),
    getPendingProviderBalance(db, bandId),
  ]);
  const { pending } = buildCollectionAccounts(events, collections);
  const performedWithBalance = pending.flatMap((account) =>
    account.events.filter((event) => event.performed && event.pendingCop > 0));
  const month = today.slice(0, 7);
  const performedThisMonth = events.filter((event) =>
    event.operational_status === "performed" && event.event_date.startsWith(`${month}-`));

  return {
    upcoming: events.filter((event) => event.event_date >= today &&
      (event.operational_status === "pending" || event.operational_status === "confirmed")).slice(0, 4),
    eventsThisMonth: performedThisMonth.length,
    contractedThisMonthCop: performedThisMonth.reduce((sum, event) => sum + Number(event.agreed_price_cop), 0),
    customerPendingCop: pending.reduce((sum, account) => sum + account.pendingCop, 0),
    memberPendingCop: obligations.reduce((sum, row) => sum + (toEventDebt(row)?.pendingCop ?? 0), 0),
    expensePendingCop,
    performedWithBalanceCount: performedWithBalance.length,
    performedPendingCop: performedWithBalance.reduce((sum, event) => sum + event.pendingCop, 0),
  };
}

export async function getHomeOverview(db: Database, bandId: number, today: string) {
  const { data, error } = await db.rpc("get_home_overview", { requested_band_id: bandId, requested_on: today });
  if (error && error.code !== "PGRST202") throw new Error("No se pudieron consultar los datos de Inicio.");
  // Durante el despliegue la API puede seguir usando el esquema anterior a la función de resumen.
  const source = error ? await readOverviewFromTables(db, bandId, today) : data;
  const overview = overviewSchema.safeParse(source);
  if (!overview.success) throw new Error("No se pudieron consultar los datos de Inicio.");
  return overview.data;
}
