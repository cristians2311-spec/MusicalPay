import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext: async () => ({ context: { bandId: 1, userId: "test-owner" } }) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));
import HomePage from "@/app/(privado)/inicio/page";

function visibleText(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(visibleText).join(" ");
  if (isValidElement<{ children?: ReactNode }>(node)) return visibleText(node.props.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}

describe("lecturas del inicio", () => {
  afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });
  it("una asignación de pagos lenta no retrasa la consulta independiente de clientes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-06T12:00:00-05:00"));
    const rows: Record<string, unknown[]> = {
      events: [
        { id: 1, client_id: 10, agreed_price_cop: 850000, operational_status: "performed", event_date: "2026-11-01" },
        { id: 2, client_id: 10, agreed_price_cop: 900000, operational_status: "reserved", event_date: "2026-11-20", occasion: "Prueba", venue: "Salón" },
      ],
      collections: [{ event_id: 1, amount_cop: 100000 }],
      obligations: [{ id: 1, beneficiary_type: "member", recognized_amount_cop: 150000 }],
      payment_allocations: [{ obligation_id: 1, amount_cop: 20000 }],
      clients: [{ id: 10, name: "Cliente de prueba" }],
    };
    const started: string[] = [];
    from.mockImplementation((table: string) => {
      const query = {
        select: () => query, eq: () => query, neq: () => query, in: () => query, order: () => query,
        then: (resolve: (value: { data: unknown[] }) => void) => {
          started.push(table);
          return new Promise<{ data: unknown[] }>((done) => setTimeout(() => done({ data: rows[table] }), 100)).then(resolve);
        },
      };
      return query;
    });
    const start = Date.now();
    let completedAfter = 0;
    const page = HomePage().then((tree) => { completedAfter = Date.now() - start; return tree; });
    await vi.advanceTimersByTimeAsync(500);
    expect(started).toContain("payment_allocations");
    expect(started).toContain("clients");
    expect(completedAfter).toBe(200);
    const output = visibleText(await page);
    expect(output).toContain("Cliente de prueba");
    expect(output).toContain("750.000");
    expect(output).toContain("130.000");
    expect(output).toContain("850.000");
    expect(started).toHaveLength(5);
  });
});
