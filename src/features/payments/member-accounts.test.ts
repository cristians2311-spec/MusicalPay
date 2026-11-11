import { describe, expect, it } from "vitest";
import { buildMemberAccounts, getStatementPayments, toPayableAccounts, type MemberObligation } from "./member-accounts";

const members = [{ id: 1, name: "Luis Pérez" }, { id: 2, name: "Ana Rojas" }, { id: 3, name: "Sin eventos" }];

function obligation(id: number, amount: number, allocations: MemberObligation["allocations"] = [], status = "performed"): MemberObligation {
  return {
    id, member_id: 1, recognized_amount_cop: amount,
    event: { id, event_number: id, occasion: `Presentación ${id}`, event_date: `2026-11-${String(id).padStart(2, "0")}`, operational_status: status },
    allocations,
  };
}

describe("estado de cuenta de músicos", () => {
  it("reconoce un evento realizado e ignora pendientes y cancelados", () => {
    const [account] = buildMemberAccounts(members.slice(0, 1), [obligation(1, 90_000), obligation(2, 70_000, [], "confirmed"), obligation(3, 70_000, [], "cancelled")]);
    expect(account).toMatchObject({ generatedCop: 90_000, paidCop: 0, pendingCop: 90_000 });
    expect(account.events).toMatchObject([{ eventId: 1, state: "pending", pendingCop: 90_000 }]);
  });

  it("atribuye un pago agrupado una sola vez y conserva el saldo parcial por evento", () => {
    const accounts = buildMemberAccounts(members, [
      obligation(1, 90_000, [{ payment_id: 9, amount_cop: 40_000 }]),
      obligation(2, 80_000, [{ payment_id: 9, amount_cop: 80_000 }]),
      obligation(3, 115_000),
    ]);
    const account = accounts.find(({ id }) => id === 1)!;
    expect(account).toMatchObject({ generatedCop: 285_000, paidCop: 120_000, pendingCop: 165_000 });
    expect(account.events.map(({ state, pendingCop }) => [state, pendingCop])).toEqual([["pending", 115_000], ["paid", 0], ["partial", 50_000]]);
    expect(toPayableAccounts(accounts)).toMatchObject([{ id: 1, pendingCop: 165_000, debts: [{ pendingCop: 115_000 }, { pendingCop: 50_000 }] }]);
    expect(getStatementPayments(account, [
      { id: 9, payment_number: 4, amount_cop: 120_000, paid_on: "2026-11-04", allocations: [{ id: 1 }] },
      { id: 8, payment_number: 3, amount_cop: 5_000, paid_on: "2026-11-03", allocations: [] },
    ])).toMatchObject([
      { number: 4, amountCop: 120_000, appliedCop: 120_000, eventCodes: ["EV-0002", "EV-0001"] },
      { number: 3, amountCop: 5_000, appliedCop: 0, eventCodes: [] },
    ]);
  });

  it("un pago total conserva el historial sin volver a sumar la deuda", () => {
    const [account] = buildMemberAccounts(members.slice(0, 1), [obligation(1, 90_000, [{ payment_id: 5, amount_cop: 90_000 }]), obligation(2, 0)]);
    expect(account).toMatchObject({ generatedCop: 90_000, paidCop: 90_000, pendingCop: 0 });
    expect(account.events.map(({ state }) => state)).toEqual(["zero", "paid"]);
    expect(toPayableAccounts([account])).toEqual([]);
    expect(buildMemberAccounts(members.slice(2), [])).toMatchObject([{ pendingCop: 0, events: [] }]);
  });
});
