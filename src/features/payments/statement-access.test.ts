import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const { findOwnerContext, createClient, notFound } = vi.hoisted(() => ({
  findOwnerContext: vi.fn(), createClient: vi.fn(), notFound: vi.fn(() => { throw new Error("not-found"); }),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/navigation", () => ({ notFound, useRouter: vi.fn() }));

import { GET } from "@/app/api/pagos/[memberId]/pdf/route";
import MemberStatementPage from "@/app/(privado)/pagos/[memberId]/page";
import { getOwnedMemberStatement, statementVersion } from "./member-account-data";

const params = { params: Promise.resolve({ memberId: "42" }) };
const url = "http://localhost/api/pagos/42/pdf";

function mockDatabase() {
  const tables: Record<string, Record<string, unknown>[]> = {
    members: [{ id: 42, band_id: 1, name: "Músico de prueba" }],
    obligations: [{ id: 2, band_id: 1, beneficiary_type: "member", origin_type: "participation", member_id: 42, recognized_amount_cop: 90_000,
      event: { id: 1, event_number: 1, occasion: "Cumpleaños de prueba", event_date: "2026-11-08", operational_status: "performed", venue: "Discoteca Cocodisk", client: { name: "Jorge Ibáñez" } }, allocations: [] }],
    payments: [],
  };
  return { from: (table: string) => {
    let rows = tables[table] ?? [];
    const query = {
      select: (columns: string) => {
        if (table === "obligations" && !columns.includes("client:clients!events_client_band_fkey(name)")) {
          rows = rows.map((row) => ({ ...row, event: { ...(row.event as Record<string, unknown>), venue: undefined, client: undefined } }));
        }
        return query;
      },
      order: () => query, limit: () => query, overrideTypes: () => query,
      eq: (column: string, value: unknown) => { rows = rows.filter((row) => column === "event.operational_status" ? (row.event as { operational_status: string }).operational_status === value : row[column] === value); return query; },
      range: () => query,
      then: <T>(resolve: (response: { data: typeof rows; error: null }) => T) => Promise.resolve(resolve({ data: rows, error: null })),
    };
    return query;
  } };
}

describe("acceso privado al estado de cuenta", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createClient.mockResolvedValue(mockDatabase());
  });

  it("no entrega el detalle o el PDF sin un propietario autorizado", async () => {
    findOwnerContext.mockResolvedValue({ context: null });
    await expect(MemberStatementPage(params)).rejects.toThrow("not-found");
    expect((await GET(new Request(url), params)).status).toBe(403);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("un propietario de otra agrupación no puede acceder cambiando el ID", async () => {
    findOwnerContext.mockResolvedValue({ context: { bandId: 2 } });
    await expect(MemberStatementPage(params)).rejects.toThrow("not-found");
    expect((await GET(new Request(url), params)).status).toBe(404);
  });

  it("muestra el cliente y el lugar junto con el código y la fecha del evento", async () => {
    findOwnerContext.mockResolvedValue({ context: { bandId: 1 } });
    const html = renderToStaticMarkup(await MemberStatementPage(params));
    expect(html).toContain("Jorge Ibáñez - Discoteca Cocodisk");
    expect(html).toContain("EV-0001");
    expect(html).toContain("8/11/2026");
    expect(html).not.toContain("Cumpleaños de prueba");
  });

  it("descarga el PDF privado solo con las mismas cifras del estado consultado", async () => {
    findOwnerContext.mockResolvedValue({ context: { bandId: 1 } });
    const data = await getOwnedMemberStatement(42);
    if (data.status !== "ok") throw new Error("No se encontró el músico de prueba");
    const version = statementVersion(data.statement);
    const detail = await getOwnedMemberStatement(42, { includeClientAndVenue: true });
    if (detail.status !== "ok") throw new Error("No se encontró el estado de cuenta detallado");
    expect(statementVersion(detail.statement)).toBe(version);
    const stale = await GET(new Request(`${url}?version=anterior`), params);
    expect(stale.status).toBe(409);
    const response = await GET(new Request(`${url}?version=${version}`), params);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    expect(new TextDecoder().decode((await response.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
  });
});
