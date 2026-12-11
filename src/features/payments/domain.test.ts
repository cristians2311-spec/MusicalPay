import { describe, expect, it } from "vitest";

import { paymentSchema, remainingObligation } from "./domain";

describe("paymentSchema", () => {
  it("requiere por lo menos una obligación", () => {
    const base = { memberId: "2", obligationIds: ["3"], amountCop: "1250", idempotencyKey: "36d0813a-17fa-487d-9835-c84ac7ccd959", paidOn: "2026-10-15", paymentMethodId: "1", reference: "", notes: "" };
    expect(paymentSchema.parse(base).obligationIds).toEqual([3]);
    expect(paymentSchema.safeParse({ ...base, obligationIds: [] }).success).toBe(false);
    expect(paymentSchema.parse(base).amountCop).toBe(1250);
    for (const amountCop of ["", "0", "12.50", "1e3", "9007199254740992"]) {
      expect(paymentSchema.safeParse({ ...base, amountCop }).success).toBe(false);
    }
  });
});

describe("remainingObligation", () => {
  it("calcula lo pendiente de una obligación", () => {
    expect(remainingObligation(100_000, 40_000)).toBe(60_000);
    expect(remainingObligation(100_000, 120_000)).toBe(0);
  });
});
