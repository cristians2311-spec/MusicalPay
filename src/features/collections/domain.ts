import { z } from "zod";

export const collectionReceiptSchema = z.object({
  amountCop: z.coerce.number().int().positive().max(9_000_000_000),
  receivedOn: z.iso.date(),
  paymentMethodId: z.coerce.number().int().positive(),
  idempotencyKey: z.uuid(),
});

export const collectionSchema = collectionReceiptSchema.extend({
  eventId: z.coerce.number().int().positive(),
  reference: z.string().trim().max(180),
  notes: z.string().trim().max(1000),
});

export function calculateEventBalance(agreedPriceCop: number, collectedCop: number) {
  return Math.max(agreedPriceCop - collectedCop, 0);
}

export type CollectionEventRow = {
  id: number;
  event_number: number;
  client_id: number;
  client: { name: string } | null;
  occasion: string;
  venue: string;
  event_date: string;
  operational_status: string;
  agreed_price_cop: number;
};

export type CollectionAmount = { event_id: number; amount_cop: number };

export type CollectionEvent = {
  id: number;
  code: string;
  occasion: string;
  venue: string;
  date: string;
  performed: boolean;
  agreedCop: number;
  collectedCop: number;
  pendingCop: number;
};

export type CollectionAccount = {
  id: number;
  name: string;
  pendingCop: number;
  events: CollectionEvent[];
};

function compareEvents(a: CollectionEvent, b: CollectionEvent) {
  return Number(b.pendingCop > 0) - Number(a.pendingCop > 0) || Number(b.performed) - Number(a.performed)
    || a.date.localeCompare(b.date) || a.id - b.id;
}

export function buildCollectionAccounts(events: CollectionEventRow[], collections: CollectionAmount[]) {
  const receivedByEvent = new Map<number, number>();
  for (const receipt of collections) {
    receivedByEvent.set(Number(receipt.event_id), (receivedByEvent.get(Number(receipt.event_id)) ?? 0) + Number(receipt.amount_cop));
  }

  const accounts = new Map<number, CollectionAccount>();
  for (const row of events) {
    if (row.operational_status === "cancelled") continue;
    const clientId = Number(row.client_id);
    const account = accounts.get(clientId) ?? { id: clientId, name: row.client?.name ?? "Cliente", pendingCop: 0, events: [] };
    const id = Number(row.id);
    const agreedCop = Number(row.agreed_price_cop);
    const collectedCop = receivedByEvent.get(id) ?? 0;
    const pendingCop = calculateEventBalance(agreedCop, collectedCop);
    account.events.push({
      id, code: `EV-${String(row.event_number).padStart(4, "0")}`, occasion: row.occasion, venue: row.venue,
      date: row.event_date, performed: row.operational_status === "performed", agreedCop, collectedCop, pendingCop,
    });
    account.pendingCop += pendingCop;
    accounts.set(clientId, account);
  }

  const all = [...accounts.values()];
  for (const account of all) account.events.sort(compareEvents);
  const pending = all.filter((account) => account.pendingCop > 0).sort((a, b) => compareEvents(a.events[0], b.events[0]));
  const settled = all.filter((account) => account.pendingCop === 0).sort((a, b) => a.name.localeCompare(b.name, "es-CO"));
  return { pending, settled };
}
