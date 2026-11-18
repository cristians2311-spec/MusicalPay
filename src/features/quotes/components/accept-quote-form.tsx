"use client";

import { startTransition, useActionState, useId, useRef, useState } from "react";

import { MoneyInput } from "@/components/ui/money-input";
import type { CollectionMethod } from "@/features/collections/data";
import { formatCop } from "@/lib/formatting";
import { acceptQuoteOptionAction, type AcceptQuoteState } from "../lifecycle-actions";

const initialState: AcceptQuoteState = { message: "" };

export function AcceptQuoteForm({ quoteId, optionId, priceCop, requiredAdvanceCop, methods, today, receiptKey }: {
  quoteId: number; optionId: number; priceCop: number; requiredAdvanceCop: number; methods: CollectionMethod[]; today: string; receiptKey: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [idempotencyKey] = useState(receiptKey);
  const [opened, setOpened] = useState(false);
  const [choice, setChoice] = useState<"" | "yes" | "no">("");
  const [amount, setAmount] = useState("");
  const [state, submit, pending] = useActionState(acceptQuoteOptionAction, initialState);
  const advanceRequired = requiredAdvanceCop > 0;
  const withAdvance = advanceRequired || choice === "yes";

  return <>
    <button className="primary-button" type="button" aria-haspopup="dialog" onClick={() => { setOpened(true); dialog.current?.showModal(); }}>
      Aceptar esta opción y crear evento
    </button>
    <dialog className="form-panel quote-entry-dialog" ref={dialog} aria-labelledby={title}
      onCancel={(event) => { if (pending) event.preventDefault(); }}>
      {opened ? <form className="record-form" aria-busy={pending} action={submit} onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        startTransition(() => submit(data));
      }}>
        <input name="quoteId" type="hidden" value={quoteId} />
        <input name="optionId" type="hidden" value={optionId} />
        <input name="idempotencyKey" type="hidden" value={idempotencyKey} />
        <div className="form-section-heading"><h2 id={title}>Crear evento</h2><p>Valor contratado · {formatCop(priceCop)}</p></div>
        {advanceRequired ? <>
          <input name="receivedAdvance" type="hidden" value="yes" />
          <p className="field-help">Anticipo mínimo solicitado · {formatCop(requiredAdvanceCop)}</p>
        </> : <fieldset className="role-picker" disabled={pending}>
          <legend className="field-label">¿El cliente te dio un anticipo?</legend>
          <div className="role-picker__options">
            <label className="role-option"><input name="receivedAdvance" type="radio" value="yes" checked={withAdvance} onChange={() => setChoice("yes")} required disabled={priceCop <= 0} /><span>Sí</span></label>
            <label className="role-option"><input name="receivedAdvance" type="radio" value="no" checked={choice === "no"} onChange={() => setChoice("no")} required /><span>No</span></label>
          </div>
        </fieldset>}
        {withAdvance ? <fieldset className="role-picker form-grid form-grid--two" disabled={pending}>
          <label className="field-group"><span className="field-label">Valor recibido (COP)</span><MoneyInput className="text-field" name="amountCop" value={amount} onValueChange={setAmount} min={Math.max(1, requiredAdvanceCop)} max={priceCop} required /></label>
          <label className="field-group"><span className="field-label">Fecha de recepción</span><input className="text-field" name="receivedOn" type="date" defaultValue={today} required /></label>
          <label className="field-group field-group--wide"><span className="field-label">Medio de pago</span><select className="text-field" name="paymentMethodId" defaultValue="" required><option value="" disabled>Selecciona un medio</option>{methods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></label>
          {methods.length === 0 ? <p className="field-help field-group--wide">Activa un medio de pago en Configuración para registrar el anticipo.</p> : null}
        </fieldset> : null}
        {withAdvance || choice ? <p className="payment-current-balance"><span>Saldo pendiente</span><strong>{formatCop(Math.max(0, priceCop - (withAdvance ? Number(amount) : 0)))}</strong></p> : null}
        {state.message ? <p className="action-message action-message--error" role="alert">{state.message}</p> : null}
        <div className="quote-entry-dialog__actions">
          <button className="secondary-button" type="button" disabled={pending} onClick={() => dialog.current?.close()}>Cancelar</button>
          <button className="primary-button" type="submit" disabled={pending || (!withAdvance && !choice) || (withAdvance && !methods.length)}>{pending ? "Creando evento…" : withAdvance ? "Crear evento y registrar anticipo" : "Crear evento"}</button>
        </div>
      </form> : null}
    </dialog>
  </>;
}
