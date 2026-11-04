import type { Metadata } from "next";

import { Brand } from "@/components/brand/brand";
import { LoginForm } from "@/features/auth/components/login-form";
import { hasSupabaseConfig } from "@/lib/env";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage() {
  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-panel__inner">
          <Brand />
          <div className="login-panel__copy">
            <span className="login-private">Acceso privado</span>
            <h1>Bienvenido de nuevo</h1>
            <p>Ingresa con la cuenta de Google autorizada para administrar la agrupación.</p>
          </div>
          <LoginForm configured={hasSupabaseConfig()} />
          <small className="login-footer">Uso exclusivo de Cristian Santiago Music</small>
        </div>
      </section>
    </main>
  );
}

