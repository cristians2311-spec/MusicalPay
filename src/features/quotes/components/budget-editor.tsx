"use client";

import { useState, useTransition } from "react";
import { MoneyInput } from "@/components/ui/money-input";
import type { BudgetOption } from "../budget";
import { saveQuoteFormatAction } from "../budget-actions";
import type { QuoteFormData } from "../form-data";
import { BudgetSummary } from "./budget-summary";

export type DraftBudgetOption = Omit<BudgetOption, "people" | "expenses" | "priceCop" | "requiredAdvanceCop" | "durationTandas" | "breakMinutes"> & {
  priceCop: string;
  requiredAdvanceCop: string | number;
  durationTandas: string;
  breakMinutes: string;
  people: (Omit<BudgetOption["people"][number], "costCop"> & { costCop: string })[];
  expenses: (Omit<BudgetOption["expenses"][number], "amountCop"> & { amountCop: string })[];
};

export function toDraftOption(option: BudgetOption): DraftBudgetOption {
  return {
    ...option,
    priceCop: String(option.priceCop),
    durationTandas: String(option.durationTandas),
    breakMinutes: option.breakMinutes === 0 ? "" : String(option.breakMinutes),
    people: option.people.map((person) => ({ ...person, costCop: String(person.costCop) })),
    expenses: option.expenses.map((expense) => ({ ...expense, amountCop: String(expense.amountCop) })),
  };
}

export function BudgetEditor({ option, onChange, data, onRegisterMember }: {
  option: DraftBudgetOption; onChange: (option: DraftBudgetOption) => void; data: QuoteFormData; onRegisterMember: (personIndex: number) => void;
}) {
  const [formatName, setFormatName] = useState("");
  const [makeDefault, setMakeDefault] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, startSaving] = useTransition();
  const [savedFormats, setSavedFormats] = useState(data.formats);
  const change = (next: Partial<DraftBudgetOption>) => onChange({ ...option, ...next, lossAcknowledged: false });

  return <div className="budget-editor">
    <label className="field-group"><span className="field-label">Usar un formato guardado</span><select className="text-field" defaultValue="" onChange={(event) => {
      const format = savedFormats.find((item) => String(item.id) === event.target.value);
      if (format) change({ name: format.name, people: format.budget.people.map((person) => ({ ...person, roleIds: [...person.roleIds], costCop: String(person.costCop) })), expenses: format.budget.expenses.map((expense) => ({ ...expense, amountCop: String(expense.amountCop) })) });
    }}><option value="">Formato personalizado</option>{savedFormats.map((format) => <option key={format.id} value={format.id}>{format.name}{format.isDefault ? " · Habitual" : ""}</option>)}</select></label>
    <p className="field-help">Un integrante por fila. Si una persona cubre varios roles, selecciónalos en la misma fila y escribe un solo pago total. El auxiliar también cuenta.</p>
    {option.people.map((person, index) => <fieldset className="budget-person" key={index}>
      <legend>{person.label || person.roleIds.map((id) => data.roles.find((role) => role.id === id)?.name).filter(Boolean).join(" + ") || `Integrante ${index + 1}`}</legend>
      <div className="budget-person__header"><details className="budget-role-picker" open={person.roleIds.length === 0}><summary>Roles y referencia</summary><label className="field-group"><span className="field-label">Referencia opcional</span><input className="text-field" maxLength={120} value={person.label} placeholder="Ej. voz principal" onChange={(event) => change({ people: option.people.map((item, i) => i === index ? { ...item, label: event.target.value } : item) })} /></label>
      <div className="budget-role-list" aria-label={`Roles del integrante ${index + 1}`}>{data.roles.map((role) => <label className="checkbox-row" key={role.id}><input type="checkbox" checked={person.roleIds.includes(role.id)} onChange={(event) => change({ people: option.people.map((item, i) => i === index ? { ...item, memberId: undefined, roleIds: event.target.checked ? [...item.roleIds, role.id] : item.roleIds.filter((id) => id !== role.id) } : item) })} /><span>{role.name}</span></label>)}</div></details><button type="button" className="quiet-button" onClick={() => change({ people: option.people.filter((_, i) => i !== index) })} aria-label={`Quitar integrante ${index + 1}`}>Quitar</button></div>
      <div className="form-grid form-grid--two">
        <label className="field-group"><span className="field-label">Pago total de este integrante (COP)</span><MoneyInput className="text-field" placeholder="90.000" value={person.costCop} onValueChange={(costCop) => change({ people: option.people.map((item, i) => i === index ? { ...item, costCop } : item) })} /></label>
        <details className="budget-musician">
          <summary>{person.memberId ? data.members.find((member) => member.id === person.memberId)?.name ?? "Músico seleccionado" : "Elegir músico (opcional)"}</summary>
          <label className="field-group">
            <span className="field-label">Músico opcional</span>
            <select className="text-field" value={person.memberId ?? ""} onChange={(event) => change({ people: option.people.map((item, i) => i === index ? { ...item, memberId: event.target.value ? Number(event.target.value) : undefined } : item) })}>
              <option value="">Elegir después</option>
              {data.members.filter((member) => person.roleIds.length > 0 && person.roleIds.every((id) => member.roleIds.includes(id)) && !option.people.some((other, otherIndex) => otherIndex !== index && other.memberId === member.id)).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
            </select>
          </label>
          {person.roleIds.length ? <button className="secondary-button budget-musician__register" type="button" aria-haspopup="dialog" onClick={() => onRegisterMember(index)}>Registrar músico</button> : <p className="field-help">Selecciona al menos un rol para registrar al músico.</p>}
        </details>
      </div>
    </fieldset>)}
    <button className="secondary-button" type="button" disabled={option.people.length >= 40 || !data.roles.length} onClick={() => change({ people: [...option.people, { label: "", roleIds: [], costCop: "" }] })}>Agregar integrante</button>
    <h3>Gastos estimados</h3><p className="field-help">Sonido, transporte y otros gastos. Estos importes no se mostrarán al cliente.</p>
    {option.expenses.map((expense, index) => <div className="budget-expense" key={index}>
      <label className="field-group"><span className="field-label">Categoría</span><select className="text-field" value={expense.categoryId} onChange={(event) => {
        const category = data.categories.find((item) => item.id === Number(event.target.value));
        if (category) change({ expenses: option.expenses.map((item, i) => i === index ? { ...item, categoryId: category.id, description: category.name } : item) });
      }}>{data.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="field-group"><span className="field-label">Costo (COP)</span><MoneyInput className="text-field" value={expense.amountCop} onValueChange={(amountCop) => change({ expenses: option.expenses.map((item, i) => i === index ? { ...item, amountCop } : item) })} /></label>
      <button className="quiet-button" type="button" onClick={() => change({ expenses: option.expenses.filter((_, i) => i !== index) })}>Quitar gasto {index + 1}</button>
    </div>)}
    <div><button className="secondary-button" type="button" disabled={option.expenses.length >= 30 || !data.categories.length} onClick={() => change({ expenses: [...option.expenses, { categoryId: data.categories[0].id, description: data.categories[0].name, amountCop: "" }] })}>Agregar gasto</button></div>
    <BudgetSummary option={option} />
    <div className="budget-save-format" aria-busy={saving}><label className="field-group"><span className="field-label">Guardar estos costos como formato</span><input className="text-field" value={formatName} onChange={(event) => setFormatName(event.target.value)} placeholder="Ej. Básico de 6" maxLength={120} /></label>
    <label className="checkbox-row"><input type="checkbox" checked={makeDefault} onChange={(event) => setMakeDefault(event.target.checked)} /><span>Usar como formación habitual y conservar los músicos elegidos</span></label>
    <button className="secondary-button" type="button" disabled={saving || !formatName.trim()} onClick={() => startSaving(async () => {
      const result = await saveQuoteFormatAction({ name: formatName, makeDefault, budget: { people: option.people, expenses: option.expenses } });
      setMessage(result.message);
      if (result.success && result.id && result.budget) {
        const saved = { id: result.id, name: formatName.trim(), budget: result.budget };
        setSavedFormats((current) => [
          ...current.filter((format) => format.id !== saved.id).map((format) => result.makeDefault ? { ...format, isDefault: false } : format),
          { ...saved, isDefault: result.makeDefault || current.some((format) => format.id === saved.id && format.isDefault) },
        ]);
      }
    })}>{saving ? "Guardando…" : "Guardar formato"}</button></div>
    {message ? <p role="status" className="action-message">{message}</p> : null}
  </div>;
}
