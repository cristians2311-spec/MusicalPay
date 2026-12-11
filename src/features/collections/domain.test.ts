import { describe, expect, it } from "vitest";

import { buildCollectionAccounts, calculateEventBalance, collectionSchema } from "./domain";

const validCollection = {
  eventId: "2",
  amountCop: "250000",
  receivedOn: "2026-10-15",
  paymentMethodId: "1",
  reference: "Nequi 123",
  notes: "Anticipo",
  idempotencyKey: "00000000-0000-4000-8000-000000000010",
};

describe("collectionSchema", () => {
  it("convierte los identificadores y el valor a números", () => {
    const collection = collectionSchema.parse(validCollection);
    expect(collection.eventId).toBe(2);
    expect(collection.amountCop).toBe(250_000);
  });

  it("rechaza cobros sin valor positivo", () => {
    expect(collectionSchema.safeParse({ ...validCollection, amountCop: "0" }).success).toBe(false);
  });
});

describe("calculateEventBalance", () => {
  it("calcula el saldo sin producir valores negativos", () => {
    expect(calculateEventBalance(1_000_000, 350_000)).toBe(650_000);
    expect(calculateEventBalance(1_000_000, 1_200_000)).toBe(0);
  });
});

describe("cuentas de cobro por cliente", () => {
  const pepito = { id: 1, event_number: 8, client_id: 3, client: { name: "Pepito Pérez" }, occasion: "Serenata", venue: "Casa", event_date: "2026-12-01", operational_status: "confirmed", agreed_price_cop: 500_000 };

  it("mantiene el saldo tras realizar el evento y mueve al cliente a la lista al día al liquidarlo", () => {
    const advance = { event_id: 1, amount_cop: 200_000 };
    const future = buildCollectionAccounts([pepito], [advance]);
    expect(future.pending[0]).toMatchObject({ name: "Pepito Pérez", pendingCop: 300_000, events: [{ agreedCop: 500_000, collectedCop: 200_000, pendingCop: 300_000, performed: false }] });
    const performed = { ...pepito, operational_status: "performed" };
    const afterEvent = buildCollectionAccounts([performed], [advance]);
    expect(afterEvent.pending[0].events[0]).toMatchObject({ pendingCop: 300_000, performed: true });
    const paid = buildCollectionAccounts([performed], [advance, { event_id: 1, amount_cop: 300_000 }]);
    expect(paid.pending).toEqual([]);
    expect(paid.settled[0]).toMatchObject({ name: "Pepito Pérez", pendingCop: 0, events: [{ collectedCop: 500_000 }] });
  });

  it("prioriza saldos de eventos realizados, agrupa por cliente y excluye cancelados", () => {
    const future = { ...pepito, id: 2, event_number: 9, client_id: 4, client: { name: "Andrea" } };
    const paid = { ...pepito, id: 3, event_number: 10 };
    const performed = { ...pepito, operational_status: "performed", event_date: "2026-11-01" };
    const cancelled = { ...future, id: 4, event_number: 11, operational_status: "cancelled" };
    const result = buildCollectionAccounts([future, paid, performed, cancelled], [{ event_id: 3, amount_cop: 600_000 }, { event_id: 4, amount_cop: 50_000 }]);
    expect(result.pending.map(({ name, pendingCop, events }) => ({ name, pendingCop, ids: events.map(({ id }) => id) }))).toEqual([
      { name: "Pepito Pérez", pendingCop: 500_000, ids: [1, 3] },
      { name: "Andrea", pendingCop: 500_000, ids: [2] },
    ]);
    expect(result.settled).toEqual([]);
  });
});
