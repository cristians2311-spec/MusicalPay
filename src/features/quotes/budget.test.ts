import { describe, expect, it } from "vitest";
import { budgetOptionSchema, calculateQuoteBudget, toPublicQuoteOption } from "./budget";

const people = [90_000, 80_000, 100_000, 90_000, 170_000, 130_000].map((costCop, index) => ({ roleIds: [index + 1], costCop, label: `Integrante ${index + 1}` }));
const budget = { people, expenses: [{ categoryId: 1, description: "Sonido", amountCop: 130_000 }] };
const option = { name: "Básico de seis", priceCop: 850_000, durationTandas: 1, breakMinutes: 0, requiredAdvanceCop: "", customerConditions: "", ...budget, lossAcknowledged: false };

describe("presupuesto de cotización", () => {
  it("incluye el pago propio y el sonido sin multiplicar por tandas", () => {
    expect(calculateQuoteBudget({ ...option, durationTandas: 3 })).toMatchObject({ peopleCostCop: 660_000, expensesCostCop: 130_000, totalCostCop: 790_000, profitCop: 60_000, memberCount: 6, viability: "profitable" });
  });
  it("considera viable cubrir exactamente todos los costos", () => {
    expect(calculateQuoteBudget({ ...option, priceCop: 790_000 })).toMatchObject({ profitCop: 0, viability: "break_even" });
  });
  it("exige reconocer la advertencia de pérdida y permite continuar después", () => {
    expect(budgetOptionSchema.safeParse({ ...option, priceCop: 750_000 }).success).toBe(false);
    expect(budgetOptionSchema.safeParse({ ...option, priceCop: 750_000, lossAcknowledged: true }).success).toBe(true);
  });
  it("cuenta personas, incluido el auxiliar, una sola vez aunque cubran varios roles", () => {
    expect(calculateQuoteBudget({ priceCop: 500_000, people: [{ roleIds: [1, 2], costCop: 100_000 }, { roleIds: [7], costCop: 50_000 }], expenses: [] })).toMatchObject({ memberCount: 2, peopleCostCop: 150_000 });
  });
  it("admite presupuestar sin nombres y rechaza costos vacíos, centavos o roles duplicados", () => {
    expect(budgetOptionSchema.safeParse(option).success).toBe(true);
    for (const costCop of ["", "1.5", -1]) {
      expect(budgetOptionSchema.safeParse({ ...option, people: [{ roleIds: [1], costCop }] }).success).toBe(false);
    }
    expect(budgetOptionSchema.safeParse({ ...option, people: [{ roleIds: [1, 1], costCop: 100 }] }).success).toBe(false);
  });
  it("rechaza una persona elegida dos veces y presupuestos sin integrantes", () => {
    expect(budgetOptionSchema.safeParse({ ...option, people: people.slice(0, 2).map((person) => ({ ...person, memberId: 4 })) }).success).toBe(false);
    expect(budgetOptionSchema.safeParse({ ...option, people: [] }).success).toBe(false);
  });
  it("separa el documento público de costos, músicos concretos y reconocimiento de pérdida", () => {
    const publicOption = toPublicQuoteOption(budgetOptionSchema.parse(option));
    expect(publicOption).toMatchObject({ name: option.name, priceCop: 850_000, memberCount: 6, includedServices: "Sonido" });
    expect(publicOption).not.toHaveProperty("people");
    expect(publicOption).not.toHaveProperty("expenses");
    expect(publicOption).not.toHaveProperty("profitCop");
    expect(publicOption).not.toHaveProperty("lossAcknowledged");
  });
});
