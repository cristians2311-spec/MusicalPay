import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext: async () => ({ context: { bandId: 1, userId: "test-owner" } }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));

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
  afterEach(() => vi.resetAllMocks());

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
});
