"use client";

import { useActionState, useState } from "react";

import { MoneyInput } from "@/components/ui/money-input";
import { createEventExpenseAction, type ExpenseFormState } from "@/features/expenses/actions";

type CategoryOption = { id: number; name: string };
const initialState: ExpenseFormState = { status: "idle", message: "" };

export function ExpenseForm({ eventId, categories, defaultDate, planned }: { eventId: number; categories: CategoryOption[]; defaultDate: string; planned: { id: number; categoryId: number; description: string; amountCop: number } }) {
  const [state, formAction, pending] = useActionState(createEventExpenseAction, initialState);
  const [categoryId, setCategoryId] = useState(String(planned.categoryId));
  const description = Number(categoryId) === planned.categoryId ? planned.description : categories.find((category) => String(category.id) === categoryId)?.name ?? "";
  return (
    <form aria-busy={pending} action={formAction} className="form-grid form-grid--two">
      <input name="eventId" type="hidden" value={eventId} />
      <input name="expenseId" type="hidden" value={planned.id} />
      <input name="description" type="hidden" value={description} />
      <input name="payeeName" type="hidden" value="Sin especificar" />
      <input name="expenseDate" type="hidden" value={defaultDate} />
      <input name="notes" type="hidden" value="" />
      <label className="field-group"><span className="field-label">Categoría *</span><select className="text-field" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} name="categoryId" required><option value="">Selecciona una categoría</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="field-group"><span className="field-label">Valor pagado (COP) *</span><MoneyInput className="text-field" defaultValue={planned.amountCop} name="amountCop" max={9_000_000_000} required /></label>
      {state.message ? <p role="status" className={`action-message field-group--wide ${state.status === "success" ? "action-message--success" : "action-message--error"}`}>{state.message}</p> : null}
      <div className="field-group--wide"><button className="primary-button" disabled={pending || categories.length === 0} type="submit">{pending ? "Guardando…" : "Confirmar gasto"}</button></div>
    </form>
  );
}
