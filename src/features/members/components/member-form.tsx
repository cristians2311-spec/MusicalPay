"use client";

import { startTransition, useActionState, useEffect, useRef } from "react";

import { createMemberAction, type CreatedMember, type MemberFormState } from "@/features/members/actions";

type RoleOption = {
  id: number;
  name: string;
};

const initialMemberFormState: MemberFormState = { status: "idle", message: "" };

function FieldError({ messages }: { messages?: string[] }) {
  if (!messages?.length) return null;
  return <span className="field-error">{messages[0]}</span>;
}

export function MemberForm({ roles, inline }: {
  roles: RoleOption[];
  inline?: { headingId: string; onCreated: (member: CreatedMember) => void; onCancel: () => void };
}) {
  const [state, formAction, pending] = useActionState<MemberFormState, FormData>(
    inline ? async (previous, data) => {
      try {
        const result = await createMemberAction(previous, data);
        if (result.status === "success") inline.onCreated(result.member);
        return result;
      } catch {
        return { status: "error", message: "No se pudo guardar el músico. Inténtalo nuevamente." };
      }
    } : createMemberAction,
    initialMemberFormState,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.status === "success") formRef.current?.reset();
  }, [state]);

  return (
    <form aria-busy={pending} ref={formRef} action={formAction} className="record-form" onSubmit={inline ? (event) => {
      event.preventDefault();
      if (pending) return;
      const data = new FormData(event.currentTarget);
      startTransition(() => formAction(data));
    } : undefined}>
      <div className="form-section-heading">
        <span className="eyebrow">Nuevo integrante</span>
        <h2 id={inline?.headingId}>{inline ? "Registrar músico" : "Agregar músico"}</h2>
        <p>{inline ? "Al guardar, el músico quedará seleccionado en esta fila." : "Asigna todos los roles que esta persona puede cubrir en una presentación."}</p>
      </div>

      <label className="field-label" htmlFor="member-name">
        Nombre <span aria-hidden="true">*</span>
      </label>
      <input
        aria-describedby="member-name-error"
        aria-invalid={Boolean(state.errors?.name)}
        className="text-field"
        id="member-name"
        maxLength={160}
        name="name"
        placeholder="Ej. Andrés Pérez"
        required
      />
      <div id="member-name-error"><FieldError messages={state.errors?.name} /></div>

      <label className="field-label" htmlFor="member-nickname">Apodo</label>
      <input
        aria-invalid={Boolean(state.errors?.nickname)}
        className="text-field"
        id="member-nickname"
        maxLength={160}
        name="nickname"
        placeholder="Nombre corto para identificarlo"
      />
      <FieldError messages={state.errors?.nickname} />

      <label className="field-label" htmlFor="member-phone">WhatsApp o teléfono</label>
      <input
        aria-invalid={Boolean(state.errors?.phone)}
        autoComplete="tel"
        className="text-field"
        id="member-phone"
        inputMode="tel"
        maxLength={30}
        name="phone"
        placeholder="300 123 4567"
      />
      <FieldError messages={state.errors?.phone} />

      <fieldset className="role-picker">
        <legend className="field-label">
          Roles <span aria-hidden="true">*</span>
        </legend>
        {inline ? <>
          <p>{roles.map((role) => role.name).join(" + ")}</p>
          {roles.map((role) => <input key={role.id} name="roleIds" type="hidden" value={role.id} />)}
        </> : <div className="role-picker__options">
          {roles.map((role) => (
            <label className="role-option" key={role.id}>
              <input name="roleIds" type="checkbox" value={role.id} />
              <span>{role.name}</span>
            </label>
          ))}
        </div>}
        <FieldError messages={state.errors?.roleIds} />
      </fieldset>

      <label className="field-label" htmlFor="member-notes">Notas</label>
      <textarea
        aria-invalid={Boolean(state.errors?.notes)}
        className="text-field text-field--area"
        id="member-notes"
        maxLength={1000}
        name="notes"
        placeholder="Disponibilidad o información útil"
        rows={3}
      />
      <FieldError messages={state.errors?.notes} />

      {state.message ? (
        <p aria-live="polite" className={`action-message action-message--${state.status}`}>
          {state.message}
        </p>
      ) : null}
      {inline ? <div className="quote-entry-dialog__actions">
        <button className="secondary-button" type="button" disabled={pending} onClick={inline.onCancel}>Cancelar</button>
        <button className="primary-button" type="submit" disabled={pending || roles.length === 0}>{pending ? "Guardando…" : "Guardar músico"}</button>
      </div> : <button className="primary-button primary-button--full" type="submit" disabled={pending || roles.length === 0}>
        {pending ? "Guardando…" : "Guardar músico"}
      </button>}
    </form>
  );
}
