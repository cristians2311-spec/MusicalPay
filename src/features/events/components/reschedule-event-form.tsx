"use client";

import { useActionState } from "react";

import { SubmitButton } from "@/components/ui/submit-button";
import { rescheduleEventAction, type RescheduleEventState } from "@/features/events/actions";

const initialState: RescheduleEventState = { status: "idle", message: "" };

export function RescheduleEventForm({ eventId, date, startTime, venue, address }: {
  eventId: number; date: string; startTime: string; venue: string; address: string;
}) {
  const [state, submit, pending] = useActionState(rescheduleEventAction, initialState);
  return (
    <details className="form-panel">
      <summary>Reprogramar evento</summary>
      <form action={submit} className="form-grid form-grid--two" aria-busy={pending}>
        <input name="eventId" type="hidden" value={eventId} />
        <label className="field-group"><span className="field-label">Fecha *</span><input className="text-field" name="eventDate" defaultValue={date} type="date" required /></label>
        <label className="field-group"><span className="field-label">Hora</span><input className="text-field" name="startTime" defaultValue={startTime} type="time" /></label>
        <label className="field-group"><span className="field-label">Lugar *</span><input className="text-field" name="venue" defaultValue={venue} minLength={2} maxLength={180} required /></label>
        <label className="field-group"><span className="field-label">Dirección</span><input className="text-field" name="address" defaultValue={address} maxLength={240} /></label>
        <label className="field-group field-group--wide"><span className="field-label">Motivo *</span><input className="text-field" name="reason" minLength={3} maxLength={500} required /></label>
        {state.message ? <p className={`field-group--wide action-message action-message--${state.status}`} role={state.status === "error" ? "alert" : "status"}>{state.message}</p> : null}
        <div className="field-group--wide"><SubmitButton disabled={pending} pendingLabel="Guardando…">Guardar cambios</SubmitButton></div>
      </form>
    </details>
  );
}
