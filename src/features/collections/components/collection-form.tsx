"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { MoneyInput } from "@/components/ui/money-input";

import { createCollectionAction, type CollectionFormState } from "@/features/collections/actions";
import type { CollectionMethod } from "@/features/collections/data";
import type { CollectionEvent } from "@/features/collections/domain";
import { formatCop, formatPaymentDate } from "@/lib/formatting";

type EventOption = Pick<CollectionEvent, "id" | "code" | "date" | "venue" | "pendingCop"> & { clientName: string };
const initialState: CollectionFormState = { status: "idle", message: "" };

export function CollectionForm({ events, paymentMethods, today, initialEventId, receiptKey }: {
  events: EventOption[]; paymentMethods: CollectionMethod[]; today: string; initialEventId?: number; receiptKey: string;
}) {
  const [state, formAction, pending] = useActionState(createCollectionAction, initialState);
  const [idempotencyKey] = useState(receiptKey);
  const [eventId, setEventId] = useState(initialEventId ? String(initialEventId) : "");
  const [amount, setAmount] = useState("");
  const selected = events.find((event) => String(event.id) === eventId);
  return (
    <form aria-busy={pending} action={formAction} className="quote-form" onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      const data = new FormData(event.currentTarget);
      startTransition(() => formAction(data));
    }}>
      <input name="idempotencyKey" type="hidden" value={idempotencyKey} />
      <section className="form-panel">
        <div className="form-section-heading"><span className="eyebrow">Ingreso recibido</span><h2>Registrar cobro</h2><p>Relaciona cada anticipo o pago final con su evento.</p></div>
        <fieldset className="role-picker form-grid form-grid--two" disabled={pending}>
          <label className="field-group field-group--wide"><span className="field-label">Evento *</span><select className="text-field" value={eventId} onChange={(event) => { setEventId(event.target.value); setAmount(""); }} name="eventId" required><option disabled value="">Selecciona un evento</option>{events.map((event) => <option key={event.id} value={event.id}>{event.code} · {event.clientName} · {event.venue} · {formatPaymentDate(event.date)}</option>)}</select></label>
          {selected ? <p className="payment-current-balance field-group--wide"><span>Saldo del evento</span><strong>{formatCop(selected.pendingCop)}</strong></p> : null}
          <label className="field-group"><span className="field-label">Valor recibido *</span><MoneyInput className="text-field" min={1} max={selected?.pendingCop} name="amountCop" value={amount} onValueChange={setAmount} required /></label>
          <label className="field-group"><span className="field-label">Fecha de recepción *</span><input className="text-field" defaultValue={today} name="receivedOn" required type="date" /></label>
          <label className="field-group"><span className="field-label">Medio de pago *</span><select className="text-field" defaultValue="" name="paymentMethodId" required><option disabled value="">Selecciona un medio</option>{paymentMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></label>
          <label className="field-group"><span className="field-label">Referencia</span><input className="text-field" maxLength={180} name="reference" placeholder="Comprobante o número de operación" /></label>
          <label className="field-group field-group--wide"><span className="field-label">Notas</span><textarea className="text-field text-field--area" maxLength={1000} name="notes" rows={3} /></label>
        </fieldset>
        {!events.length ? <p className="action-message">No hay eventos con saldo pendiente.</p> : null}
        {!paymentMethods.length ? <p className="action-message action-message--error">Activa un medio de pago en Configuración.</p> : null}
      </section>
      {state.message ? <p className="action-message action-message--error" role="alert">{state.message}</p> : null}
      <div className="sticky-form-actions"><Link className="secondary-button" href="/cobros">Cancelar</Link><button className="primary-button" disabled={pending || !selected || !paymentMethods.length} type="submit">{pending ? "Guardando…" : "Registrar cobro"}</button></div>
    </form>
  );
}
