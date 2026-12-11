"use client";

import { useActionState, useState } from "react";

import { SubmitButton } from "@/components/ui/submit-button";
import { recordQuoteDecisionAction } from "@/features/quotes/decision-actions";

export function QuoteDecisionForm({ quoteId, revisionId, expired }: {
  quoteId: number;
  revisionId: number;
  expired: boolean;
}) {
  const [message, action] = useActionState(recordQuoteDecisionAction, "");
  const [decision, setDecision] = useState("");
  return <details className="content-card">
    <summary>Registrar otra decisión</summary>
    <form action={action} className="form-grid">
      <input name="quoteId" type="hidden" value={quoteId} />
      <input name="revisionId" type="hidden" value={revisionId} />
      <label className="field-group">
        <span className="field-label">Resultado de esta revisión</span>
        <select className="text-field" name="decision" required value={decision} onChange={(event) => setDecision(event.target.value)}>
          <option value="">Elige una decisión</option>
          <option value="rejected">El cliente rechazó la cotización</option>
          {expired ? <option value="expired">La vigencia terminó</option> : null}
          <option value="cancelled">Cancelar la cotización</option>
        </select>
      </label>
      {message ? <p className="action-message action-message--error" role="alert">{message}</p> : null}
      <div><SubmitButton className="secondary-button" disabled={!decision}>Registrar decisión</SubmitButton></div>
    </form>
  </details>;
}
