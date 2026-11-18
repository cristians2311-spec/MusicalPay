import { remainingObligation } from "./domain";

export { formatPaymentDate } from "@/lib/formatting";

type Member = { id: number; name: string };
type Allocation = { payment_id: number; amount_cop: number };
export type MemberObligation = {
  id: number;
  member_id: number;
  recognized_amount_cop: number;
  event: {
    id: number; event_number: number; occasion: string; event_date: string; operational_status: string;
    venue?: string | null; client?: { name: string } | null;
  } | null;
  allocations: Allocation[];
};

export const debtStateLabels = { pending: "Pendiente", partial: "Pago parcial", paid: "Pagado", zero: "Sin importe" } as const;

export type EventDebt = {
  obligationId: number;
  eventId: number;
  code: string;
  title: string;
  clientAndVenue?: string;
  date: string;
  generatedCop: number;
  paidCop: number;
  pendingCop: number;
  state: keyof typeof debtStateLabels;
  allocations: Allocation[];
};

type MemberAccount = Member & { generatedCop: number; paidCop: number; pendingCop: number; events: EventDebt[] };

export type MemberPaymentRow = {
  id: number;
  member_id: number;
  payment_number: number;
  paid_on: string;
  amount_cop: number;
  reference: string | null;
  allocations: { id: number }[];
};

export type StatementPayment = { id: number; number: number; date: string; amountCop: number; appliedCop: number; eventCodes: string[] };
export type MemberStatement = MemberAccount & { payments: StatementPayment[] };
export type PayableAccount = Member & { pendingCop: number; debts: Pick<EventDebt, "obligationId" | "code" | "title" | "date" | "pendingCop">[] };

export function toEventDebt(row: MemberObligation): EventDebt | null {
  const { event, allocations } = row;
  if (!event || event.operational_status !== "performed") return null;
  const generatedCop = Number(row.recognized_amount_cop);
  const paidCop = allocations.reduce((sum, allocation) => sum + Number(allocation.amount_cop), 0);
  const pendingCop = remainingObligation(generatedCop, paidCop);
  const state = generatedCop === 0 ? "zero" : pendingCop === 0 ? "paid" : paidCop > 0 ? "partial" : "pending";
  const clientAndVenue = [event.client?.name.trim(), event.venue?.trim()].filter(Boolean).join(" - ");
  return {
    obligationId: Number(row.id), eventId: Number(event.id),
    code: `EV-${String(event.event_number).padStart(4, "0")}`, title: event.occasion, date: event.event_date,
    clientAndVenue: clientAndVenue || undefined, generatedCop, paidCop, pendingCop, state, allocations,
  };
}

export function buildMemberAccounts(members: Member[], obligations: MemberObligation[]): MemberAccount[] {
  const accounts = members.map((member): MemberAccount => ({ id: Number(member.id), name: member.name, generatedCop: 0, paidCop: 0, pendingCop: 0, events: [] }));
  const byMember = new Map(accounts.map((account) => [account.id, account]));
  for (const row of obligations) {
    const account = byMember.get(Number(row.member_id));
    const debt = toEventDebt(row);
    if (!account || !debt) continue;
    account.events.push(debt);
    account.generatedCop += debt.generatedCop;
    account.paidCop += debt.paidCop;
    account.pendingCop += debt.pendingCop;
  }
  for (const account of accounts) account.events.sort((a, b) => b.date.localeCompare(a.date) || b.eventId - a.eventId);
  return accounts.sort((a, b) => a.name.localeCompare(b.name, "es-CO") || a.id - b.id);
}

export function getStatementPayments(account: MemberAccount, payments: Pick<MemberPaymentRow, "id" | "payment_number" | "paid_on" | "amount_cop" | "allocations">[]): StatementPayment[] {
  const byPayment = new Map<number, { appliedCop: number; eventCodes: Set<string> }>();
  for (const event of account.events) {
    for (const allocation of event.allocations) {
      const id = Number(allocation.payment_id);
      const applied = byPayment.get(id) ?? { appliedCop: 0, eventCodes: new Set<string>() };
      applied.appliedCop += Number(allocation.amount_cop);
      applied.eventCodes.add(event.code);
      byPayment.set(id, applied);
    }
  }
  return payments.flatMap((payment) => {
    const applied = byPayment.get(Number(payment.id));
    // A payment allocated after the obligations read belongs to a newer snapshot.
    if (!applied && payment.allocations.length) return [];
    return [{ id: Number(payment.id), number: Number(payment.payment_number), date: payment.paid_on, amountCop: Number(payment.amount_cop), appliedCop: applied?.appliedCop ?? 0, eventCodes: [...(applied?.eventCodes ?? [])] }];
  }).sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

export function toPayableAccounts(accounts: MemberAccount[]): PayableAccount[] {
  return accounts.filter(({ pendingCop }) => pendingCop > 0).map(({ id, name, pendingCop, events }) => ({
    id, name, pendingCop,
    debts: events.filter((event) => event.pendingCop > 0).map(({ obligationId, code, title, date, pendingCop }) => ({ obligationId, code, title, date, pendingCop })),
  }));
}
