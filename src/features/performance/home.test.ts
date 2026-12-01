import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const { rpc, getCollectionEvents, getCollectionAmounts, getMemberObligations, getPendingProviderBalance } = vi.hoisted(() => ({
  rpc: vi.fn(),
  getCollectionEvents: vi.fn(),
  getCollectionAmounts: vi.fn(),
  getMemberObligations: vi.fn(),
  getPendingProviderBalance: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext: async () => ({ context: { bandId: 1, userId: "test-owner" } }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
vi.mock("@/features/collections/data", () => ({ getCollectionEvents, getCollectionAmounts }));
vi.mock("@/features/payments/member-account-data", () => ({ getMemberObligations, getPendingProviderBalance }));
import HomePage from "@/app/(privado)/inicio/page";

describe("lecturas del inicio", () => {
  afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

  it("recibe el resumen de Inicio en una consulta y muestra los saldos", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T12:00:00-05:00"));
    rpc.mockResolvedValue({
      data: {
        upcoming: [{ id: 2, agreed_price_cop: 900_000, operational_status: "confirmed", event_date: "2026-11-07",
          occasion: "Prueba", venue: "Salón", starts_at: "2026-11-08T00:00:00Z", client: { name: "Cliente de prueba" } }],
        eventsThisMonth: 1, contractedThisMonthCop: 850_000, customerPendingCop: 1_650_000,
        memberPendingCop: 130_000, expensePendingCop: 65_000, performedWithBalanceCount: 1, performedPendingCop: 750_000,
      },
      error: null,
    });

    const output = renderToStaticMarkup(await HomePage());
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_home_overview", { requested_band_id: 1, requested_on: "2026-11-06" });
    expect(getCollectionEvents).not.toHaveBeenCalled();
    expect(output).toContain("Cliente de prueba");
    expect(output).toContain("Mañana");
    expect(output).toContain("Confirmado");
    expect(output).toContain("1.650.000");
    expect(output).toContain("130.000");
    expect(output).toContain("65.000");
    expect(output).toContain("850.000");
  });

  it("carga la agenda y los saldos con el esquema anterior cuando falta la función de Inicio", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T12:00:00-05:00"));
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    const client = { name: "Cliente de prueba" };
    const performed = {
      id: 1, event_number: 1, client_id: 1, occasion: "Presentación realizada", venue: "Salón",
      event_date: "2026-11-05", starts_at: null, operational_status: "performed", agreed_price_cop: 850_000, client,
    };
    getCollectionEvents.mockResolvedValue([performed, {
      ...performed, id: 2, event_number: 2, occasion: "Presentación confirmada", event_date: "2026-11-07",
      operational_status: "confirmed", agreed_price_cop: 900_000,
    }]);
    getCollectionAmounts.mockResolvedValue([{ event_id: 1, amount_cop: 100_000 }]);
    getMemberObligations.mockResolvedValue([{
      id: 1, member_id: 1, recognized_amount_cop: 180_000, event: performed, allocations: [{ payment_id: 1, amount_cop: 50_000 }],
    }]);
    getPendingProviderBalance.mockResolvedValue(65_000);

    const output = renderToStaticMarkup(await HomePage());
    expect(getCollectionEvents).toHaveBeenCalledExactlyOnceWith({ rpc }, 1);
    expect(output).toContain("Presentación confirmada");
    expect(output).not.toContain("Presentación realizada");
    expect(output).toContain("1.650.000");
    expect(output).toContain("130.000");
    expect(output).toContain("65.000");
    expect(output).toContain("850.000");
    expect(output).not.toContain("No se pudieron cargar los datos de Inicio");
  });

  it("conserva el aviso cuando una lectura de compatibilidad falla", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    getCollectionEvents.mockResolvedValue([]);
    getCollectionAmounts.mockRejectedValue(new Error("Error de prueba"));
    getMemberObligations.mockResolvedValue([]);
    getPendingProviderBalance.mockResolvedValue(0);

    const output = renderToStaticMarkup(await HomePage());
    expect(output).toContain("No se pudieron cargar los datos de Inicio");
    expect(output).not.toContain("Todo en orden");
  });

  it("muestra el error de carga en vez de saldos en cero", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("Error de prueba") });
    const output = renderToStaticMarkup(await HomePage());
    expect(output).toContain("No se pudieron cargar los datos de Inicio");
    expect(output).not.toContain("Todo en orden");
    expect(getCollectionEvents).not.toHaveBeenCalled();
  });
});
