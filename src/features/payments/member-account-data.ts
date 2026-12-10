import "server-only";

import { createHash } from "node:crypto";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { movementCursorFilter, movementPageSize, toMovementPage, type MovementCursor } from "@/lib/movement-history";
import { createClient } from "@/lib/supabase/server";
import { remainingObligation } from "./domain";
import { buildMemberAccounts, getStatementPayments, type MemberObligation, type MemberPaymentRow, type MemberStatement } from "./member-accounts";

type Database = Awaited<ReturnType<typeof createClient>>;
type MemberAccountFilters = { memberId?: number; includeClientAndVenue?: boolean };
type ObligationWithAllocations = Pick<MemberObligation, "id" | "recognized_amount_cop" | "allocations">;
type ReadPage<T> = (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>;
const pageSize = 500; // Below the project's Data API row limit.

async function readAll<T>(page: ReadPage<T>) {
  const rows: T[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await page(offset, offset + pageSize - 1);
    if (error || !data) throw new Error("No se pudo consultar el estado de cuenta.");
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}

async function readObligationsWithAllocations<T extends ObligationWithAllocations>(db: Database, bandId: number, page: ReadPage<T>) {
  const obligations = await readAll(page);
  // PostgREST also caps embedded rows. Page payments for any obligation that hits that limit.
  await Promise.all(obligations.filter(({ allocations }) => allocations.length >= 1000).map(async (row) => {
    row.allocations = await readAll<MemberObligation["allocations"][number]>((from, to) => db.from("payment_allocations")
      .select("payment_id,amount_cop").eq("band_id", bandId).eq("obligation_id", row.id).order("id").range(from, to));
  }));
  return obligations;
}

export async function getMemberObligations(db: Database, bandId: number, { memberId, obligationIds, includeClientAndVenue }: MemberAccountFilters & { obligationIds?: number[] } = {}) {
  const eventFields = `id,event_number,occasion,event_date,operational_status${includeClientAndVenue ? ",venue,client:clients!events_client_band_fkey(name)" : ""}`;
  return readObligationsWithAllocations<MemberObligation>(db, bandId, (from, to) => {
    let query = db.from("obligations")
      .select(`id,member_id,recognized_amount_cop,event:events!obligations_event_band_fkey!inner(${eventFields}),allocations:payment_allocations!payment_allocations_obligation_band_fkey(payment_id,amount_cop)`)
      .eq("band_id", bandId).eq("beneficiary_type", "member").eq("origin_type", "participation").eq("event.operational_status", "performed");
    if (memberId !== undefined) query = query.eq("member_id", memberId);
    if (obligationIds) query = query.in("id", obligationIds);
    return query.order("id").range(from, to).overrideTypes<MemberObligation[], { merge: false }>();
  });
}

export async function getPendingProviderBalance(db: Database, bandId: number) {
  const obligations = await readObligationsWithAllocations<ObligationWithAllocations>(db, bandId, (from, to) => db.from("obligations")
    .select("id,recognized_amount_cop,event:events!obligations_event_band_fkey!inner(operational_status),allocations:payment_allocations!payment_allocations_obligation_band_fkey(payment_id,amount_cop)")
    .eq("band_id", bandId).eq("beneficiary_type", "provider").in("status", ["pending", "partial"])
    .neq("event.operational_status", "cancelled").order("id").range(from, to)
    .overrideTypes<ObligationWithAllocations[], { merge: false }>());
  return obligations.reduce((total, { recognized_amount_cop, allocations }) => {
    const paidCop = allocations.reduce((sum, allocation) => sum + Number(allocation.amount_cop), 0);
    return total + remainingObligation(Number(recognized_amount_cop), paidCop);
  }, 0);
}

export async function getMemberAccounts(db: Database, bandId: number, filters: MemberAccountFilters = {}) {
  const [members, obligations] = await Promise.all([
    readAll<{ id: number; name: string }>((from, to) => {
      let query = db.from("members").select("id,name").eq("band_id", bandId);
      if (filters.memberId !== undefined) query = query.eq("id", filters.memberId);
      return query.order("id").range(from, to);
    }),
    getMemberObligations(db, bandId, filters),
  ]);
  return buildMemberAccounts(members, obligations);
}

export async function getMemberPaymentBalances(db: Database, bandId: number) {
  type BalanceRow = { id: number; name: string; pending_cop: number };
  const page = async (from: number, to: number) => {
    const { data, error } = await db.rpc("get_member_payment_balances", { requested_band_id: bandId })
      .order("id").range(from, to).overrideTypes<BalanceRow[], { merge: false }>();
    return { data: Array.isArray(data) ? data : null, error };
  };
  const first = await page(0, pageSize - 1);
  if (first.error?.code === "PGRST202") {
    return (await getMemberAccounts(db, bandId)).map(({ id, name, pendingCop }) => ({ id, name, pendingCop }));
  }
  const balances = await readAll<BalanceRow>((from, to) => from === 0 ? Promise.resolve(first) : page(from, to));
  return balances.map(({ id, name, pending_cop }) => ({ id: Number(id), name, pendingCop: Number(pending_cop) }))
    .sort((a, b) => a.name.localeCompare(b.name, "es-CO") || a.id - b.id);
}

export async function getMemberPaymentHistory(db: Database, bandId: number, cursor: MovementCursor | null) {
  const ascending = cursor?.direction === "newer";
  const query = db.from("payments").select("id,payment_number,member_id,amount_cop,paid_on,reference")
    .eq("band_id", bandId).eq("beneficiary_type", "member");
  const filtered = cursor
    ? query.filter("paid_on", ascending ? "gte" : "lte", cursor.date).or(movementCursorFilter("paid_on", cursor))
    : query;
  const { data, error } = await filtered.order("paid_on", { ascending }).order("id", { ascending })
    .limit(movementPageSize + 1).overrideTypes<Omit<MemberPaymentRow, "allocations">[], { merge: false }>();
  if (error || !data) throw new Error("No se pudo consultar el historial de pagos.");
  return toMovementPage(data, cursor, (row) => row.paid_on);
}

export async function getMemberPayments(db: Database, bandId: number, memberId?: number) {
  const rows = await readAll<MemberPaymentRow>((from, to) => {
    let query = db.from("payments").select("id,payment_number,member_id,amount_cop,paid_on,reference,allocations:payment_allocations!payment_allocations_payment_band_fkey(id)")
      .eq("band_id", bandId).eq("beneficiary_type", "member").limit(1, { referencedTable: "allocations" });
    if (memberId !== undefined) query = query.eq("member_id", memberId);
    return query.order("id").range(from, to).overrideTypes<MemberPaymentRow[], { merge: false }>();
  });
  return rows.sort((a, b) => b.paid_on.localeCompare(a.paid_on) || Number(b.id) - Number(a.id));
}

export function parseMemberId(value: string) {
  const id = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function getOwnedMemberStatement(memberId: number, { includeClientAndVenue }: Pick<MemberAccountFilters, "includeClientAndVenue"> = {}) {
  const { context } = await findOwnerContext();
  if (!context) return { status: "unauthorized" } as const;
  const db = await createClient();
  const [account] = await getMemberAccounts(db, context.bandId, { memberId, includeClientAndVenue });
  if (!account) return { status: "missing" } as const;
  // Payments are immutable. Reading them after obligations ensures each
  // allocation in the statement has its corresponding recorded payment.
  const payments = getStatementPayments(account, await getMemberPayments(db, context.bandId, memberId));
  return { status: "ok", statement: { ...account, payments } } as const;
}

export function statementVersion(statement: MemberStatement) {
  // Embedded allocation order need not be stable; the PDF uses the totals and
  // payment movements, which are already ordered and contain the same facts.
  const events = statement.events.map(({ code, title, date, generatedCop, paidCop, pendingCop, state }) =>
    ({ code, title, date, generatedCop, paidCop, pendingCop, state }));
  return createHash("sha256").update(JSON.stringify({ ...statement, events })).digest("hex");
}
