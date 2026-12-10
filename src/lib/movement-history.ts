type MovementKey = { date: string; id: number };
export type MovementCursor = MovementKey & { direction: "older" | "newer" };
export type MovementSearchParams = { antes?: string | string[]; despues?: string | string[] };
export type MovementPage<T> = { rows: T[]; older: MovementKey | null; newer: MovementKey | null };

export const movementPageSize = 25;

export function parseMovementCursor({ antes, despues }: MovementSearchParams): MovementCursor | null {
  if ((antes === undefined) === (despues === undefined)) return null;
  const value = antes ?? despues;
  const match = typeof value === "string" && /^(\d{4}-\d{2}-\d{2}):([1-9]\d{0,15})$/.exec(value);
  if (!match) return null;
  const [, date, rawId] = match;
  const parsed = new Date(`${date}T00:00:00Z`);
  const id = Number(rawId);
  if (date.startsWith("0000") || Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== date || !Number.isSafeInteger(id)) return null;
  return { date, id, direction: antes === undefined ? "newer" : "older" };
}

export function movementCursorFilter(column: "received_on" | "paid_on", cursor: MovementCursor) {
  const operator = cursor.direction === "older" ? "lt" : "gt";
  return `${column}.${operator}.${cursor.date},and(${column}.eq.${cursor.date},id.${operator}.${cursor.id})`;
}

export function toMovementPage<T extends { id: number }>(data: T[], cursor: MovementCursor | null, dateOf: (row: T) => string): MovementPage<T> {
  const more = data.length > movementPageSize;
  const rows = data.slice(0, movementPageSize);
  const ascending = cursor?.direction === "newer";
  if (ascending) rows.reverse();
  const first = rows[0];
  const last = rows.at(-1);
  return {
    rows,
    older: last && (ascending || more) ? { id: last.id, date: dateOf(last) } : null,
    newer: first && (ascending ? more : cursor !== null) ? { id: first.id, date: dateOf(first) } : null,
  };
}
