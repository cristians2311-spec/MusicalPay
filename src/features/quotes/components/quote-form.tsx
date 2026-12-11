"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { MoneyInput } from "@/components/ui/money-input";
import { ClientForm } from "@/features/clients/components/client-form";
import { MemberForm } from "@/features/members/components/member-form";
import { budgetOptionSchema, budgetQuoteSchema, calculateQuoteBudget, quoteBudgetSchema, type BudgetQuote } from "../budget";
import { refreshQuoteClientsAction, saveBudgetQuoteAction } from "../budget-actions";
import { formatCop } from "../domain";
import type { QuoteFormData } from "../form-data";
import { BudgetEditor, toDraftOption, type DraftBudgetOption } from "./budget-editor";
import { BudgetSummary } from "./budget-summary";

const steps = ["Formato y costos", "Precio y viabilidad", "Datos del documento", "Revisión"];
const emptyFields = { clientId: "", eventDate: "", startTime: "", venue: "", address: "", occasion: "Presentación musical", validityDays: "7", generalConditions: "", internalNotes: "" };

export function QuoteForm({ data, initial }: { data: QuoteFormData; initial?: BudgetQuote }) {
  const createOption = (): DraftBudgetOption => ({ name: "Propuesta principal", priceCop: "", durationTandas: "1", breakMinutes: "", requiredAdvanceCop: "", customerConditions: "", lossAcknowledged: false, expenses: [], people: data.roles.filter((role) => ["Acordeón", "Voz", "Caja", "Guacharaca", "Bajo", "Guitarra"].includes(role.name)).map((role) => ({ label: "", roleIds: [role.id], costCop: "" })) });
  const [step, setStep] = useState(0);
  const [options, setOptions] = useState<DraftBudgetOption[]>(() => {
    if (initial) return initial.options.map(toDraftOption);
    const preferred = data.formats.find((format) => format.isDefault);
    const option = createOption();
    return [preferred ? {
      ...option,
      name: preferred.name,
      people: preferred.budget.people.map((person) => ({ ...person, costCop: String(person.costCop) })),
      expenses: preferred.budget.expenses.map((expense) => ({ ...expense, amountCop: String(expense.amountCop) })),
    } : option];
  });
  const [fields, setFields] = useState(() => initial ? { ...emptyFields, clientId: String(initial.clientId), eventDate: initial.eventDate, startTime: initial.startTime, venue: initial.venue, address: initial.address, occasion: initial.occasion, validityDays: String(initial.validityDays), generalConditions: initial.generalConditions, internalNotes: initial.internalNotes } : emptyFields);
  const [error, setError] = useState("");
  const [members, setMembers] = useState(data.members);
  const [memberTarget, setMemberTarget] = useState<{ optionIndex: number; personIndex: number } | null>(null);
  const [clients, setClients] = useState(data.clients);
  const [refreshingClients, startRefreshingClients] = useTransition();
  const [clientsMessage, setClientsMessage] = useState("");
  const [clientFormVersion, setClientFormVersion] = useState(0);
  const [state, action, pending] = useActionState(saveBudgetQuoteAction, { message: "" });
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const memberDialog = useRef<HTMLDialogElement>(null);
  const memberDialogTitle = useId();
  const clientDialog = useRef<HTMLDialogElement>(null);
  const clientDialogTitle = useId();
  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => { if (memberTarget) memberDialog.current?.showModal(); }, [memberTarget]);
  const reviewTime = fields.startTime ? new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(`2000-01-01T${fields.startTime}:00-05:00`)) : "";
  const payload = { ...fields, quoteId: initial?.quoteId, baseRevisionNumber: initial?.baseRevisionNumber ?? 0, options };
  const changeOption = (index: number, next: DraftBudgetOption) => setOptions((current) => current.map((option, i) => i === index ? next : option));
  const changeField = (field: keyof typeof emptyFields, value: string) => setFields((current) => ({ ...current, [field]: value }));

  function next() {
    setError("");
    const invalidInput = form.current?.querySelector<HTMLInputElement>('input[inputmode="numeric"]:invalid, input[type="number"]:invalid');
    if (invalidInput) {
      invalidInput.reportValidity();
      return;
    }
    if (step < 2) {
      for (const [index, option] of options.entries()) {
        const result = step === 0 ? quoteBudgetSchema.safeParse(option) : budgetOptionSchema.safeParse(option);
        if (!result.success) { setError(`Propuesta ${index + 1}: ${result.error.issues[0]?.message ?? "Revisa los datos."}`); return; }
      }
    } else {
      const result = budgetQuoteSchema.safeParse(payload);
      if (!result.success) {
        const issue = result.error.issues[0];
        setError(`Revisa ${issue?.path.join(" · ") || "los datos"}: ${issue?.message ?? "Completa los campos obligatorios."}`);
        return;
      }
    }
    setStep((current) => Math.min(current + 1, 3));
  }

  return <><form ref={form} aria-busy={pending} action={action} className="quote-form quote-wizard" noValidate onSubmit={(event) => {
    if (step !== 3) { event.preventDefault(); next(); }
  }}>
    <input name="payload" type="hidden" value={JSON.stringify(payload)} />
    <nav className="quote-steps" aria-label="Progreso de la cotización">{steps.map((label, index) => <span className={index === step ? "is-current" : index < step ? "is-complete" : ""} aria-current={index === step ? "step" : undefined} key={label}><b>{index + 1}</b>{label}</span>)}</nav>
    <section className="form-panel"><div className="form-section-heading"><span className="eyebrow">Paso {step + 1} de 4</span><h2 ref={heading} tabIndex={-1}>{steps[step]}</h2><p>{step === 0 ? "Calcula primero. Los datos del cliente y del evento pueden esperar." : step === 1 ? "Tú decides el precio. Comprueba cuánto queda después de cubrir todos los costos." : step === 2 ? "Completa la información que aparecerá en el documento del cliente." : "Revisa cada propuesta antes de guardar el borrador."}</p></div>
      {step < 2 ? <div className="option-stack">{options.map((option, index) => <article className="quote-option" key={index}>
        <div className="quote-option__heading"><h3>{options.length === 1 ? "Propuesta" : `Opción ${index + 1}`}</h3>{step === 0 && options.length > 1 ? <button type="button" className="quiet-button" onClick={() => setOptions((current) => current.filter((_, i) => i !== index))}>Quitar opción</button> : null}</div>
        {step === 0 ? <BudgetEditor option={option} data={{ ...data, members }} onChange={(nextOption) => changeOption(index, nextOption)} onRegisterMember={(personIndex) => setMemberTarget({ optionIndex: index, personIndex })} /> : <>
          <h3>{option.name}</h3><BudgetSummary option={option} showResult={option.priceCop !== ""} />
          <div className="form-grid form-grid--two">
            <label className="field-group"><span className="field-label">Precio final al cliente (COP)</span><MoneyInput className="text-field budget-price-input" value={option.priceCop} onValueChange={(priceCop) => changeOption(index, { ...option, priceCop, lossAcknowledged: false })} /><small>{option.priceCop !== "" ? formatCop(option.priceCop) : "Escribe el valor que quieres cobrar"}</small></label>
            <label className="field-group"><span className="field-label">Tandas</span><input className="text-field" type="number" inputMode="decimal" min="0.5" max="12" step="0.5" required value={option.durationTandas} onChange={(event) => changeOption(index, { ...option, durationTandas: event.target.value })} /><small>1 tanda = 1 hora. Los pagos no se multiplican.</small></label>
            <label className="field-group"><span className="field-label">Descanso (minutos, opcional)</span><input className="text-field" type="number" inputMode="numeric" min="0" max="360" step="1" value={option.breakMinutes} onChange={(event) => changeOption(index, { ...option, breakMinutes: event.target.value })} /></label>
            <label className="field-group"><span className="field-label">Anticipo solicitado (opcional)</span><MoneyInput className="text-field" value={option.requiredAdvanceCop} onValueChange={(requiredAdvanceCop) => changeOption(index, { ...option, requiredAdvanceCop })} /></label>
          </div>
          {option.priceCop !== "" && calculateQuoteBudget(option).profitCop < 0 ? <label className="checkbox-row budget-loss-confirm"><input type="checkbox" checked={option.lossAcknowledged} onChange={(event) => changeOption(index, { ...option, lossAcknowledged: event.target.checked })} /><span>Reconozco que esta propuesta no cubre los costos y quiero continuar de todas formas.</span></label> : null}
        </>}
      </article>)}{step === 0 ? <button className="secondary-button" type="button" disabled={options.length >= 5} onClick={() => setOptions((current) => [...current, { ...createOption(), name: `Alternativa ${current.length + 1}` }])}>Agregar alternativa ({options.length}/5)</button> : null}</div> : null}
      {step === 2 ? <div className="form-grid form-grid--two">
        <div className="field-group field-group--wide">
          <label className="field-group"><span className="field-label">Cliente *</span><select className="text-field" value={fields.clientId} onChange={(event) => changeField("clientId", event.target.value)}><option value="">Selecciona un cliente</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.name}{client.phone ? ` · ${client.phone}` : ""}</option>)}</select></label>
          <div className="quote-client-actions">
            <button className="secondary-button" type="button" aria-haspopup="dialog" disabled={refreshingClients} onClick={() => clientDialog.current?.showModal()}>Crear cliente</button>
            <button className="quiet-button" type="button" aria-busy={refreshingClients} disabled={refreshingClients} onClick={() => startRefreshingClients(async () => { try { const result = await refreshQuoteClientsAction(); if (result.clients) setClients(result.clients); setClientsMessage(result.message); } catch { setClientsMessage("No se pudo actualizar la lista. Inténtalo nuevamente."); } })}>{refreshingClients ? "Actualizando…" : "Actualizar clientes"}</button>
          </div>
          <div role="status">{clientsMessage}</div>
        </div>
        <label className="field-group"><span className="field-label">Fecha *</span><input className="text-field" type="date" value={fields.eventDate} onInput={(event) => changeField("eventDate", event.currentTarget.value)} onChange={(event) => changeField("eventDate", event.target.value)} /></label>
        <label className="field-group"><span className="field-label">Hora de Colombia</span><input className="text-field" type="time" value={fields.startTime} onInput={(event) => changeField("startTime", event.currentTarget.value)} onChange={(event) => changeField("startTime", event.target.value)} /></label>
        <label className="field-group"><span className="field-label">Lugar *</span><input className="text-field" value={fields.venue} maxLength={180} onChange={(event) => changeField("venue", event.target.value)} /></label>
        <label className="field-group"><span className="field-label">Vigencia (días)</span><input className="text-field" type="number" min="1" max="90" value={fields.validityDays} onChange={(event) => changeField("validityDays", event.target.value)} /></label>
      </div> : null}
      {step === 3 ? <div className="option-stack"><div className="pending-list"><div><span>Cliente</span><strong>{clients.find((client) => String(client.id) === fields.clientId)?.name}</strong></div><div><span>Evento</span><strong>{fields.occasion} · {fields.venue}</strong></div><div><span>Fecha y hora</span><strong>{fields.eventDate}{fields.startTime ? ` · ${reviewTime}` : " · Hora por acordar"}</strong></div></div>{options.map((option, index) => <article className="quote-option" key={index}><h3>{options.length > 1 ? `Opción ${index + 1}: ` : ""}{option.name}</h3><strong className="budget-review-price">{formatCop(option.priceCop)}</strong><p>{option.people.length} integrantes · {option.durationTandas} tanda(s)</p><p>{option.expenses.map((expense) => expense.description).join(" · ")}</p><details><summary>Ver presupuesto interno privado</summary><BudgetSummary option={option} showResult /></details></article>)}<p className="field-help">El documento del cliente no incluye costos, pagos a músicos, utilidad ni advertencias internas. El borrador debe emitirse antes de compartirlo.</p></div> : null}
    </section>
    {error || state.message ? <p role="alert" className="action-message action-message--error">{error || state.message}</p> : null}
    <div className="sticky-form-actions"><Link className="text-link" href="/cotizaciones">Salir</Link>{step > 0 ? <button className="secondary-button" type="button" disabled={pending} onClick={() => { setError(""); setStep(step - 1); }}>Anterior</button> : null}{step < 3 ? <button key="next-step" className="primary-button" type="button" onClick={next}>Continuar</button> : <button key="save-quote" className="primary-button" type="submit" disabled={pending}>{pending ? "Guardando…" : initial?.quoteId ? "Guardar nueva revisión" : "Guardar borrador"}</button>}</div>
  </form>
    {memberTarget ? <dialog className="form-panel quote-entry-dialog" ref={memberDialog} aria-labelledby={memberDialogTitle}
      onCancel={(event) => {
        if (event.currentTarget.querySelector('form[aria-busy="true"]')) event.preventDefault();
      }}
      onClose={() => setMemberTarget(null)}>
      <MemberForm roles={data.roles.filter((role) => options[memberTarget.optionIndex]?.people[memberTarget.personIndex]?.roleIds.includes(role.id))} inline={{
        headingId: memberDialogTitle,
        onCancel: () => memberDialog.current?.close(),
        onCreated: (member) => {
          setMembers((current) => [...current.filter((item) => item.id !== member.id), member].sort((a, b) => a.name.localeCompare(b.name, "es-CO")));
          setOptions((current) => current.map((option, optionIndex) => optionIndex !== memberTarget.optionIndex ? option : {
            ...option,
            people: option.people.map((person, personIndex) => personIndex === memberTarget.personIndex ? { ...person, memberId: member.id } : person),
          }));
          setError("");
          memberDialog.current?.close();
        },
      }} />
    </dialog> : null}
    {step === 2 ? <dialog className="form-panel quote-entry-dialog" ref={clientDialog} aria-labelledby={clientDialogTitle}
      onCancel={(event) => {
        if (event.currentTarget.querySelector('form[aria-busy="true"]')) event.preventDefault();
      }}
      onClose={() => setClientFormVersion((version) => version + 1)}>
      <ClientForm key={clientFormVersion} headingId={clientDialogTitle} onCancel={() => clientDialog.current?.close()} onCreated={(client) => {
        setClients((current) => [...current.filter((item) => item.id !== client.id), client].sort((a, b) => a.name.localeCompare(b.name, "es-CO")));
        changeField("clientId", String(client.id));
        setError("");
        setClientsMessage("Cliente creado y seleccionado.");
        clientDialog.current?.close();
      }} />
    </dialog> : null}
  </>;
}
