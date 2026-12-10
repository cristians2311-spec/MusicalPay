import { isValidElement, type ComponentProps, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { from, findOwnerContext } = vi.hoisted(() => ({ from: vi.fn(), findOwnerContext: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));
vi.mock("@/features/events/participation-actions", () => ({ addEventParticipationAction: vi.fn(), cancelEventAction: vi.fn(), markEventPerformedAction: vi.fn() }));
vi.mock("@/features/events/budget-actions", () => ({ assignBudgetMemberAction: vi.fn() }));
vi.mock("@/features/expenses/actions", () => ({ createEventExpenseAction: vi.fn() }));

import EventDetailPage from "@/app/(privado)/eventos/[id]/page";
import { EventBudget } from "@/features/events/components/event-budget";

type Row = Record<string, number | string | boolean | { name: string } | null>;
const rows: Record<string, Row[]> = {
  events: [{ band_id: 1, id: 17, event_number: 17, client_id: 5, acceptance_id: 3, occasion: "Presentación de prueba", agreed_price_cop: 300_000, operational_status: "confirmed", event_date: "2026-11-11", starts_at: null, half_tanda_units: 2, venue: "Salón", address: null }],
  clients: [{ band_id: 1, id: 5, name: "Cliente de prueba" }],
  event_participations: [{ band_id: 1, event_id: 17, id: 7, member_id: 9, budget_person_id: 15, agreed_fee_cop: 150_000, participation_status: "assigned", member: { name: "Músico archivado de prueba" } }],
  members: [
    { band_id: 1, id: 9, name: "Músico archivado de prueba", is_active: false, archived_at: "2026-11-10" },
    { band_id: 1, id: 18, name: "Músico activo de prueba", is_active: true, archived_at: null },
  ],
  member_roles: [{ band_id: 1, member_id: 9, role_id: 5 }, { band_id: 1, member_id: 18, role_id: 5 }],
  roles: [{ band_id: 1, id: 5, name: "Voz", is_active: true }],
  event_expenses: [{ band_id: 1, event_id: 17, id: 12, category_id: 8, description: "Sonido", payee_name: "Sin especificar", estimated_amount_cop: 100_000, actual_amount_cop: 60_000, expense_date: "2026-11-11" }],
  expense_categories: [{ band_id: 1, id: 8, name: "Sonido", is_active: true }],
  quote_acceptances: [{ band_id: 1, id: 3, option_id: 10, revision_id: 11, quote_id: 12 }],
  quote_options: [
    { band_id: 1, id: 10, revision_id: 11, option_number: 1, name: "Aceptada", price_cop: 300_000, half_tanda_units: 2, break_minutes: 0, required_advance_cop: null, customer_conditions: null, budget_recorded: true, loss_acknowledged: false },
    { band_id: 1, id: 20, revision_id: 11, option_number: 2, name: "Otra opción", price_cop: 800_000, half_tanda_units: 2, break_minutes: 0, required_advance_cop: null, customer_conditions: null, budget_recorded: true, loss_acknowledged: false },
  ],
  quote_budget_people: [
    { band_id: 1, id: 15, option_id: 10, member_id: 9, label: "Voz", cost_cop: 130_000 },
    { band_id: 1, id: 16, option_id: 20, member_id: 9, label: "Otro presupuesto", cost_cop: 700_000 },
  ],
  quote_estimated_expenses: [{ band_id: 1, option_id: 10, category_id: 8, description: "Sonido", amount_cop: 100_000 }],
  quote_budget_person_roles: [{ band_id: 1, budget_person_id: 15, role_id: 5 }],
};

function findBudget(node: ReactNode): ComponentProps<typeof EventBudget> | undefined {
  if (Array.isArray(node)) return node.map(findBudget).find(Boolean);
  if (!isValidElement<{ children?: ReactNode }>(node)) return undefined;
  if (node.type === EventBudget) return node.props as ComponentProps<typeof EventBudget>;
  return findBudget(node.props.children);
}

function visibleText(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(visibleText).join(" ");
  if (isValidElement<{ children?: ReactNode }>(node)) return visibleText(node.props.children);
  return typeof node === "string" || typeof node === "number" ? String(node) : "";
}

const params = { params: Promise.resolve({ id: "17" }), searchParams: Promise.resolve({}) };
const reads: { table: string; at: number; count: number }[] = [];
let fixture: typeof rows;
const unavailable = new Set<string>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  reads.length = 0;
  unavailable.clear();
  fixture = structuredClone(rows);
  findOwnerContext.mockResolvedValue({ context: { bandId: 1, userId: "test-owner" } });
  from.mockImplementation((table: string) => {
    let result = fixture[table] ?? [];
    let single = false;
    const query = {
      select: () => query, order: () => query, overrideTypes: () => query,
      eq: (key: string, value: Row[string]) => { result = result.filter((row) => row[key] === value); return query; },
      is: (key: string, value: Row[string]) => query.eq(key, value),
      in: (key: string, values: Row[string][]) => { result = result.filter((row) => values.includes(row[key])); return query; },
      single: () => { single = true; return query; },
      maybeSingle: () => { single = true; return query; },
      then: (resolve: (value: { data: Row[] | Row | null; error: Error | null }) => unknown) => {
        reads.push({ table, at: Date.now(), count: result.length });
        const reply = unavailable.has(table) ? { data: null, error: new Error("Fallo de prueba") } : { data: single ? result[0] ?? null : result, error: null };
        return new Promise<typeof reply>((done) => setTimeout(() => done(reply), 100)).then(resolve);
      },
    };
    return query;
  });
});
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

async function renderEvent() {
  const pending = EventDetailPage(params).then(async (page) => {
    const budget = findBudget(page);
    if (!budget) throw new Error("Falta la formación presupuestada");
    return visibleText(await EventBudget(budget));
  });
  await vi.runAllTimersAsync();
  return pending;
}

describe("lecturas del evento con presupuesto", () => {
  it("reutiliza las lecturas y solo trae la opción aceptada, sin perder nombres históricos", async () => {
    const output = await renderEvent();
    for (const table of ["event_participations", "event_expenses", "quote_budget_people", "members", "member_roles"]) {
      expect(reads.filter((read) => read.table === table)).toHaveLength(1);
    }
    expect(reads.find((read) => read.table === "members")?.count).toBe(1);
    expect(reads.find((read) => read.table === "quote_options")?.count).toBe(1);
    expect(reads.find((read) => read.table === "quote_acceptances")?.at).toBe(reads.find((read) => read.table === "clients")?.at);
    expect(output).toContain("Músico archivado de prueba");
    expect(output).toContain("230.000");
    expect(output).toContain("210.000");
    expect(output).not.toContain("Otro presupuesto");
    expect(output).not.toContain("No hay músicos disponibles");
  });

  it("lee los gastos actualizados en cada render y no consulta un evento de otra agrupación", async () => {
    expect(await renderEvent()).toContain("210.000");
    fixture.event_expenses[0].actual_amount_cop = 70_000;
    expect(await renderEvent()).toContain("220.000");
    findOwnerContext.mockResolvedValue({ context: { bandId: 2, userId: "other-owner" } });
    reads.length = 0;
    const result = expect(EventDetailPage(params)).rejects.toThrow(/404/);
    await vi.runAllTimersAsync();
    await result;
    expect(reads.map((read) => read.table)).toEqual(["events"]);
  });

  it("muestra el fallo de consulta sin presentar nómina, gastos o evento inexistentes", async () => {
    unavailable.add("event_participations");
    unavailable.add("event_expenses");
    const detail = EventDetailPage(params);
    await vi.runAllTimersAsync();
    const output = visibleText(await detail);
    expect(output).toContain("No se pudo cargar la nómina");
    expect(output).toContain("No se pudieron cargar los gastos");
    expect(output).not.toContain("Aún no has asignado");
    expect(output).not.toContain("No hay gastos presupuestados");

    unavailable.add("events");
    const failedEvent = EventDetailPage(params);
    await vi.runAllTimersAsync();
    expect(visibleText(await failedEvent)).toContain("No se pudo cargar el evento");
  });

  it("identifica al músico archivado y conserva su ausencia en la nómina", async () => {
    fixture.event_participations[0].participation_status = "absent";
    const page = EventDetailPage(params);
    await vi.runAllTimersAsync();
    const output = visibleText(await page);
    expect(output).toContain("Músico archivado de prueba");
    expect(output).toContain("Ausente");
    expect(output).toContain("Asigna al menos un músico");
  });

  it("ofrece aplicar la formación sólo en un evento manual pendiente y sin asignaciones", async () => {
    const fromQuote = EventDetailPage(params);
    await vi.runAllTimersAsync();
    expect(visibleText(await fromQuote)).not.toContain("Aplicar formación habitual");

    fixture.events[0].operational_status = "pending";
    fixture.events[0].acceptance_id = null;
    fixture.event_participations = [];
    const manual = EventDetailPage({ ...params, searchParams: Promise.resolve({ formacion: "sin-sugerencias" }) });
    await vi.runAllTimersAsync();
    const output = visibleText(await manual);
    expect(output).toContain("Aplicar formación habitual");
    expect(output).toContain("La formación habitual no tiene músicos disponibles");
  });
});
