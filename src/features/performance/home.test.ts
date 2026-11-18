import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext: async () => ({ context: { bandId: 1, userId: "test-owner" } }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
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
    expect(output).toContain("Cliente de prueba");
    expect(output).toContain("Mañana");
    expect(output).toContain("Confirmado");
    expect(output).toContain("1.650.000");
    expect(output).toContain("130.000");
    expect(output).toContain("65.000");
    expect(output).toContain("850.000");
  });

  it("muestra el error de carga en vez de saldos en cero", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("Error de prueba") });
    const output = renderToStaticMarkup(await HomePage());
    expect(output).toContain("No se pudieron cargar los datos de Inicio");
    expect(output).not.toContain("Todo en orden");
  });
});
