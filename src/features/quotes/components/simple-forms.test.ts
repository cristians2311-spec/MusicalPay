import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { budgetQuoteSchema } from "../budget";
import { eventExpenseSchema } from "@/features/expenses/domain";

vi.mock("../budget-actions", () => ({ saveBudgetQuoteAction: vi.fn(), refreshQuoteClientsAction: vi.fn(), saveQuoteFormatAction: vi.fn() }));
vi.mock("@/features/clients/actions", () => ({ createClientAction: vi.fn() }));
vi.mock("@/features/members/actions", () => ({ createMemberAction: vi.fn() }));
vi.mock("@/features/expenses/actions", () => ({ createEventExpenseAction: vi.fn() }));

import { QuoteForm } from "./quote-form";
import { BudgetEditor, type DraftBudgetOption } from "./budget-editor";
import { ExpenseForm } from "@/features/expenses/components/expense-form";

const data = { clients: [{ id: 1, name: "Cliente", phone: null }], roles: [{ id: 1, name: "Acordeón" }], members: [], formats: [], categories: [{ id: 1, name: "Sonido" }] };
const option: DraftBudgetOption = { name: "Propuesta principal", people: [{ label: "", roleIds: [1], costCop: "130000" }], expenses: [{ categoryId: 1, description: "Sonido", amountCop: "150000" }], priceCop: "300000", durationTandas: "1", breakMinutes: "", requiredAdvanceCop: "", customerConditions: "", lossAcknowledged: false };

function hiddenValues(html: string) {
  const values = [...html.matchAll(/<input\b[^>]*>/g)].flatMap(([tag]) => {
    if (!tag.includes('type="hidden"')) return [];
    const name = /name="([^"]*)"/.exec(tag)?.[1];
    const value = /value="([^"]*)"/.exec(tag)?.[1] ?? "";
    return name ? [[name, value.replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#x27;/g, "'")]] : [];
  });
  return Object.fromEntries(values);
}

describe("formularios simplificados", () => {
  it("no pide nombre ni servicio y genera una cotización válida con los datos restantes", () => {
    const html = renderToStaticMarkup(createElement(QuoteForm, { data }));
    expect(html).not.toContain("Nombre de la propuesta");
    const payload = JSON.parse(hiddenValues(html).payload);
    expect(payload.options[0]).toMatchObject({ durationTandas: "1", breakMinutes: "" });
    expect(budgetQuoteSchema.safeParse({ ...payload, clientId: 1, eventDate: "2027-01-20", venue: "Salón principal", options: [option] }).success).toBe(true);
    const budget = renderToStaticMarkup(createElement(BudgetEditor, { data, option, onChange: () => {}, onRegisterMember: () => {} }));
    expect(budget).not.toContain("Servicio incluido");
    expect(budget).toContain('value="150.000"');
    expect(budget).toContain("Registrar músico");
  });

  it("confirma el gasto presupuestado pidiendo solo categoría y precio", () => {
    const html = renderToStaticMarkup(createElement(ExpenseForm, {
      eventId: 2, categories: data.categories, defaultDate: "2027-01-20",
      planned: { id: 3, categoryId: 1, description: "Sonido contratado", amountCop: 150000 },
    }));
    expect(html.match(/<label\b/g)).toHaveLength(2);
    expect(html).not.toContain("Pagado a *");
    expect(html).not.toContain("Concepto *");
    const values = hiddenValues(html);
    expect(values.expenseId).toBe("3");
    expect(values.amountCop).toBe("150000");
    const parsed = eventExpenseSchema.safeParse({ ...values, categoryId: "1" });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toMatchObject({ description: "Sonido contratado", amountCop: 150000, expenseDate: "2027-01-20" });
  });

  it("conserva los datos históricos de los campos retirados al editar una cotización", () => {
    const initial = budgetQuoteSchema.parse({ clientId: 1, eventDate: "2027-01-20", startTime: "20:00", venue: "Salón", address: "Entrada lateral", occasion: "Cumpleaños", validityDays: 7, generalConditions: "Condiciones acordadas", internalNotes: "Nota privada anterior", options: [{ ...option, name: "Formato anterior", durationTandas: 1.5, breakMinutes: 20, customerConditions: "Condiciones particulares" }] });
    const html = renderToStaticMarkup(createElement(QuoteForm, { data, initial }));
    const payload = JSON.parse(hiddenValues(html).payload);
    expect(payload.options[0]).toMatchObject({ durationTandas: "1.5", breakMinutes: "20" });
    expect(budgetQuoteSchema.parse(payload)).toEqual(initial);
  });
});
