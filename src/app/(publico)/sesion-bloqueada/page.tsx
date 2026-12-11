import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Brand } from "@/components/brand/brand";
import { signOutAction } from "@/features/auth/actions";
import { LoginForm } from "@/features/auth/components/login-form";
import { getAuthenticatedUser, getOwnerSessionLock } from "@/lib/auth/owner-context";

export const metadata: Metadata = { title: "Sesión bloqueada" };

export default async function LockedSessionPage() {
  const { data: { user } } = await getAuthenticatedUser();
  if (!user) redirect("/iniciar-sesion");
  const { status } = await getOwnerSessionLock(user.id);
  if (status === "expired") redirect("/iniciar-sesion");
  if (status === "active") redirect("/inicio");

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="login-panel__inner">
          <Brand />
          <div className="login-panel__copy">
            <h1>Sesión bloqueada</h1>
            <p>Ingresa tu contraseña para desbloquear la sesión.</p>
          </div>
          <LoginForm resume configured />
          <form action={signOutAction}><button className="quiet-button" type="submit">Cerrar sesión</button></form>
        </div>
      </section>
    </main>
  );
}
