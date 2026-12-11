"use client";

import { useRef, useState, useTransition } from "react";
import { generateRecoveryCodesAction } from "@/features/auth/recovery-code-actions";

export function RecoveryCodesPanel({ initialCount }: { initialCount: number | null }) {
  const [count, setCount] = useState(initialCount);
  const [codes, setCodes] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  function generate(form: FormData) {
    setError("");
    startTransition(async () => {
      try {
        const result = await generateRecoveryCodesAction(form);
        if ("codes" in result) {
          setCodes(result.codes);
          setCount(result.codes.length);
        } else {
          setError(result.error);
        }
      } catch {
        setError("No se pudo confirmar la generación. Vuelve a intentarlo.");
      } finally {
        formRef.current?.reset();
      }
    });
  }

  function download() {
    const url = URL.createObjectURL(new Blob([["Códigos de recuperación de MusicalPay", ...codes].join("\n")], {
      type: "text/plain;charset=utf-8",
    }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "codigos-recuperacion-musicalpay.txt";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <article className="content-card">
      <h2>Códigos de recuperación</h2>
      {count === null ? (
        <p role="status">Los códigos de recuperación no están disponibles en este momento.</p>
      ) : (
        <p role="status">{count === 1 ? "1 código disponible" : `${count} códigos disponibles`}</p>
      )}
      {codes.length ? (
        <>
          <p>Guarda estos códigos ahora. Solo se muestran en esta pantalla al generarlos.</p>
          <ul className="pending-list">{codes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
          <div className="sticky-form-actions">
            <button type="button" className="primary-button" onClick={download}>Guardar códigos</button>
            <button type="button" className="secondary-button" onClick={() => setCodes([])}>Ocultar códigos</button>
          </div>
        </>
      ) : count !== null ? (
        <form ref={formRef} action={generate} className="login-credentials" aria-busy={pending}>
          <p>Verifica tu identidad para generar cinco códigos. Si ya tienes códigos, el juego anterior quedará invalidado.</p>
          <div className="field-group">
            <label className="field-label" htmlFor="recovery-current-password">Contraseña actual</label>
            <input id="recovery-current-password" className="text-field" type="password" name="password" autoComplete="current-password" maxLength={4096} required />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" type="submit" disabled={pending}>{count ? "Generar cinco códigos nuevos" : "Generar cinco códigos"}</button>
        </form>
      ) : null}
    </article>
  );
}
