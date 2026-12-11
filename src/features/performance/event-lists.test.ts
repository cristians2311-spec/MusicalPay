import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { from, rpc } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext: async () => ({ context: { bandId: 1, userId: "test-owner" } }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from, rpc }) }));

import EventsPage from "@/app/(privado)/eventos/page";
import StatisticsPage from "@/app/(privado)/estadisticas/page";

function event(index: number) {
  return {
    id: index + 1, event_number: index + 1, occasion: `Presentación de prueba ${index + 1}`,
    operational_status: "confirmed", financial_status: "open", event_date: "2026-11-18",
    venue: "Salón de prueba", agreed_price_cop: 100_000, client: { name: "Cliente de prueba" },
  };
}

function fixtures(rows: Record<string, { id: number }[]>, failTable?: string) {
  rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
  const ranges: { start: number; end: number }[] = [];
  const cursors: { table: string; after: number; limit: number }[] = [];
  from.mockImplementation((table: string) => {
    let result = rows[table] ?? [];
    let after = 0;
    const query = {
      select: () => query, order: () => query, eq: () => query, gte: () => query, lt: () => query, lte: () => query,
      overrideTypes: () => query,
      range: (start: number, end: number) => { ranges.push({ start, end }); result = result.slice(start, end + 1); return query; },
      gt: (_: string, id: number) => { after = id; result = result.filter((row) => row.id > id); return query; },
      limit: (limit: number) => { cursors.push({ table, after, limit }); result = result.slice(0, limit); return query; },
      then: (resolve: (reply: { data: typeof result | null; error: Error | null }) => unknown) => Promise.resolve(
        table === failTable ? { data: null, error: new Error("Fallo de prueba") } : { data: result, error: null },
      ).then(resolve),
    };
    return query;
  });
  return { ranges, cursors };
}

describe("agenda y estadísticas", () => {
  let now = Date.UTC(2026, 10, 18, 12);
  beforeEach(() => {
    now += 120_000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
  });

  it("consulta solo una página de agenda y detecta si queda otra", async () => {
    const { ranges } = fixtures({ events: Array.from({ length: 52 }, (_, index) => event(index)) });
    const first = renderToStaticMarkup(await EventsPage({ searchParams: Promise.resolve({}) }));
    expect(first).toContain("Presentación de prueba 25");
    expect(first).not.toContain("Presentación de prueba 26");
    expect(first).toContain("Página siguiente");
    const last = renderToStaticMarkup(await EventsPage({ searchParams: Promise.resolve({ vista: "anteriores", pagina: "3" }) }));
    expect(last).toContain("Eventos anteriores");
    expect(last).toContain("Presentación de prueba 52");
    expect(last).toContain("Página anterior");
    expect(last).not.toContain("Página siguiente");
    expect(ranges).toEqual([{ start: 0, end: 25 }, { start: 50, end: 75 }]);
  });

  it("calcula las cifras con más de 1000 participaciones y recupera un mes inválido", async () => {
    const events = Array.from({ length: 1001 }, (_, index) => event(index));
    const { cursors } = fixtures({ events, event_participations: events.map(({ id }) => ({
      id, event_id: id, member_id: 1, agreed_fee_cop: 10_000, member: { name: "Músico de prueba" },
    })) });
    const report = renderToStaticMarkup(await StatisticsPage({ searchParams: Promise.resolve({ mes: "2026-13" }) }));
    expect(report).toContain("No se reconoció el mes solicitado");
    expect(report).toContain("1001 eventos");
    expect(report).toContain("10.010.000");
    for (const table of ["events", "event_participations"]) {
      expect(cursors.filter((entry) => entry.table === table).map(({ after, limit }) => [after, limit])).toEqual([[0, 500], [500, 500], [1000, 500]]);
    }
  });

  it("carga el mes con una sola consulta agregada y conserva el orden por nombre", async () => {
    rpc.mockResolvedValue({ data: {
      eventCount: 2, contractedCop: 500_000,
      members: [
        { memberId: 1, name: "Zoe", eventCount: 1, contractedCop: 10_000 },
        { memberId: 3, name: "Álvaro", eventCount: 2, contractedCop: 25_000 },
      ],
    }, error: null });
    const report = renderToStaticMarkup(await StatisticsPage({ searchParams: Promise.resolve({ mes: "2024-02" }) }));
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_monthly_statistics", { requested_band_id: 1, requested_month: "2024-02-01" });
    expect(from).not.toHaveBeenCalled();
    expect(report).toContain("500.000");
    expect(report).toContain("25.000");
    expect(report.indexOf("Álvaro")).toBeLessThan(report.indexOf("Zoe"));
  });

  it("muestra la indisponibilidad sin sustituirla por datos vacíos o ceros", async () => {
    fixtures({}, "events");
    const agenda = renderToStaticMarkup(await EventsPage({ searchParams: Promise.resolve({}) }));
    expect(agenda).toContain("No fue posible cargar los eventos");
    expect(agenda).not.toContain("Aún no hay eventos");
    fixtures({ events: [event(0)] }, "event_participations");
    const report = renderToStaticMarkup(await StatisticsPage({ searchParams: Promise.resolve({ mes: "2026-11" }) }));
    expect(report).toContain("No se pudo cargar el reporte");
    expect(report).not.toContain("Valor contratado");
  });

  it("muestra el error de acceso sin recurrir a las tablas", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501" } });
    const report = renderToStaticMarkup(await StatisticsPage({ searchParams: Promise.resolve({ mes: "2026-11" }) }));
    expect(report).toContain("No se pudo cargar el reporte");
    expect(from).not.toHaveBeenCalled();
  });

  it("evita repetir la consulta ausente y la vuelve a intentar después de la migración", async () => {
    fixtures({});
    const searchParams = Promise.resolve({ mes: "2026-11" });
    await StatisticsPage({ searchParams });
    await StatisticsPage({ searchParams });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(from).toHaveBeenCalledTimes(4);

    vi.setSystemTime(now + 60_001);
    rpc.mockResolvedValue({ data: { eventCount: 3, contractedCop: 0, members: [] }, error: null });
    const report = renderToStaticMarkup(await StatisticsPage({ searchParams }));
    expect(report).toContain("<strong>3</strong>");
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(from).toHaveBeenCalledTimes(4);
  });
});
