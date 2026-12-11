"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/components/ui/submit-button";
import { updateFinancialReviewAction } from "@/features/events/financial-review-actions";

export function FinancialReview({ eventId, closed, result }: {
  eventId: number;
  closed: boolean;
  result?: string;
}) {
  const [message, action] = useActionState(updateFinancialReviewAction, "");
  const [reason, setReason] = useState("");
  const [reviewed, setReviewed] = useState(false);
  return <article className="content-card" aria-labelledby="financial-review-title">
    <div className="section-heading"><h2 id="financial-review-title">Cierre financiero</h2></div>
    {result === "close" ? <p role="status">Cuentas cerradas.</p> : null}
    {result === "reopen" ? <p role="status">Cuentas reabiertas para revisión.</p> : null}
    <form action={action} className="form-grid">
      <input name="eventId" type="hidden" value={eventId} />
      <input name="step" type="hidden" value={closed ? "reopen" : "close"} />
      {closed ? <label className="field-group">
        <span className="field-label">Motivo de reapertura</span>
        <input className="text-field" maxLength={500} minLength={5} name="reason" required value={reason} onChange={(event) => setReason(event.target.value)} />
      </label> : <label className="checkbox-row">
        <input type="checkbox" name="reviewed" value="yes" required checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />
        <span>Revisé participantes, gastos y saldos del evento.</span>
      </label>}
      {message ? <p className="action-message action-message--error" role="alert">{message}</p> : null}
      <div><SubmitButton className="secondary-button">{closed ? "Reabrir cuentas" : "Cerrar cuentas"}</SubmitButton></div>
    </form>
  </article>;
}
