import { describe, expect, it } from "vitest";

import { movementCursorFilter, parseMovementCursor, toMovementPage } from "./movement-history";

const sameDay = "2026-12-09";
const previousDay = "2026-12-08";
const rows = Array.from({ length: 61 }, (_, index) => ({
  id: 61 - index,
  date: index < 30 ? sameDay : previousDay,
}));
const dateOf = (row: (typeof rows)[number]) => row.date;

describe("financial history pagination", () => {
  it("moves backward and forward across dates and movements on the same date", () => {
    const newest = toMovementPage(rows.slice(0, 26), null, dateOf);
    expect(newest.rows).toEqual(rows.slice(0, 25));
    expect(newest.older).toEqual(rows[24]);
    expect(newest.newer).toBeNull();

    const middle = toMovementPage(rows.slice(25, 51), { ...rows[24], direction: "older" }, dateOf);
    expect(middle.rows).toEqual(rows.slice(25, 50));
    expect(middle.newer).toEqual(rows[25]);
    expect(middle.older).toEqual(rows[49]);

    const oldest = toMovementPage(rows.slice(50), { ...rows[49], direction: "older" }, dateOf);
    expect(oldest.rows).toEqual(rows.slice(50));
    expect(oldest.older).toBeNull();

    const backToMiddle = toMovementPage(rows.slice(24, 50).reverse(), { ...rows[50], direction: "newer" }, dateOf);
    expect(backToMiddle).toEqual(middle);
    const backToNewest = toMovementPage(rows.slice(0, 25).reverse(), { ...rows[25], direction: "newer" }, dateOf);
    expect(backToNewest).toEqual(newest);
  });

  it("interpolates only canonical dates and safe positive integers", () => {
    const before = parseMovementCursor({ antes: "2024-02-29:108" });
    const after = parseMovementCursor({ despues: "2026-12-09:24" });
    expect(before && movementCursorFilter("received_on", before)).toBe("received_on.lt.2024-02-29,and(received_on.eq.2024-02-29,id.lt.108)");
    expect(after && movementCursorFilter("paid_on", after)).toBe("paid_on.gt.2026-12-09,and(paid_on.eq.2026-12-09,id.gt.24)");
    expect(parseMovementCursor({})).toBeNull();
    expect(parseMovementCursor({ antes: [`${sameDay}:9`] })).toBeNull();
    expect(parseMovementCursor({ antes: `${sameDay}:9`, despues: `${sameDay}:10` })).toBeNull();
    for (const antes of ["2025-02-29:3", "0000-01-01:3", "2026-12-09:0", "2026-12-09:9007199254740992", "2026-12-09:24,"]) {
      expect(parseMovementCursor({ antes })).toBeNull();
    }
  });
});
