import type { Metadata } from "next";

import { Brand } from "@/components/brand/brand";
import { LoginForm } from "@/features/auth/components/login-form";
import { getOAuthErrorMessage } from "@/features/auth/oauth-result";
import { hasSupabaseConfig } from "@/lib/env";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default async function LoginPage({ searchParams }: PageProps<"/iniciar-sesion">) {
  const { error, motivo, clave } = await searchParams;
  const message = getOAuthErrorMessage(
    typeof error === "string" ? error : undefined,
    typeof motivo === "string" ? motivo : undefined,
  );
  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-panel__inner">
          <Brand />
          <div className="login-panel__copy">
            <span className="login-private">Acceso privado</span>
            <h1>Bienvenido de nuevo</h1>
            <p>Ingresa con tu correo y contraseña para administrar la agrupación.</p>
          </div>
          {message ? <p className="form-error" role="alert">{message}</p> : null}
          {clave === "actualizada" && <p className="form-message" role="status">Tu contraseña se actualizó. Ya puedes iniciar sesión.</p>}
          <LoginForm configured={hasSupabaseConfig()} />
          <small className="login-footer">Uso exclusivo de Cristian Santiago Music</small>
        </div>
      </section>
    </main>
  );
}

