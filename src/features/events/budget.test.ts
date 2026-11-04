import { describe, expect, it } from "vitest";
import { calculateEventBudget } from "./budget";

const data = { priceCop: 850_000, people: [{ id: 1, costCop: 660_000 }], participations: [] as { budgetPersonId: number | null; feeCop: number }[], expenses: [{ estimatedCop: 130_000, actualCop: null as number | null }] };
describe("seguimiento del presupuesto aceptado", () => {
  it("mantiene los costos pendientes en la proyección y no inventa utilidad", () => {
    expect(calculateEventBudget(data)).toMatchObject({ projectedCostCop: 790_000, profitCop: 60_000, pendingPeople: 1, pendingExpenses: 1 });
  });
  it("sustituye la estimación por el pago acordado y el gasto real sin duplicarlos", () => {
    expect(calculateEventBudget({ ...data, participations: [{ budgetPersonId: 1, feeCop: 700_000 }], expenses: [{ estimatedCop: 130_000, actualCop: 150_000 }] })).toMatchObject({ projectedCostCop: 850_000, profitCop: 0, pendingPeople: 0, pendingExpenses: 0 });
    expect(data.people[0].costCop).toBe(660_000);
  });
  it("incluye músicos adicionales y gastos reales de cero pesos", () => {
    expect(calculateEventBudget({ ...data, participations: [{ budgetPersonId: 1, feeCop: 660_000 }, { budgetPersonId: null, feeCop: 80_000 }], expenses: [{ estimatedCop: 130_000, actualCop: 0 }] })).toMatchObject({ projectedCostCop: 740_000, profitCop: 110_000, pendingExpenses: 0 });
  });
});
