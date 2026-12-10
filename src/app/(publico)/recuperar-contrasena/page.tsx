import type { Metadata } from "next";
import Link from "next/link";

import { Brand } from "@/components/brand/brand";
import { RecoveryForm } from "@/features/auth/components/recovery-form";

export const metadata: Metadata = { title: "Recuperar contraseña", referrer: "same-origin" };

export default function PasswordRecoveryPage() {
  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-panel__inner">
          <Brand />
          <div className="login-panel__copy">
            <h1>Recupera tu contraseña</h1>
            <p>Usa uno de los códigos que guardaste para definir una contraseña nueva.</p>
          </div>
          <RecoveryForm />
          <Link className="text-link" href="/iniciar-sesion">Volver a iniciar sesión</Link>
        </div>
      </section>
    </main>
  );
}
