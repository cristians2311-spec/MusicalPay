import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { SessionIdleGuard } from "@/features/auth/components/session-idle-guard";
import { getAuthenticatedUser, getOwnerSessionLock } from "@/lib/auth/owner-context";
import { idleMs, lockPath } from "@/lib/auth/session-lock";
import { hasSupabaseConfig } from "@/lib/env";
import { getAuthorizedOwnerEmail } from "@/lib/server-env";

export default async function PrivateLayout({ children }: { children: ReactNode }) {
  if (!hasSupabaseConfig()) {
    redirect("/iniciar-sesion?estado=sin-configurar");
  }

  const {
    data: { user },
  } = await getAuthenticatedUser();

  if (!user) {
    redirect("/iniciar-sesion");
  }

  const allowedEmail = getAuthorizedOwnerEmail();
  if (!allowedEmail || user.email?.toLocaleLowerCase("en-US") !== allowedEmail) {
    redirect("/acceso-no-autorizado");
  }

  const { lock, status } = await getOwnerSessionLock(user.id);
  if (!lock || status === "expired") redirect("/iniciar-sesion");
  if (status === "locked") redirect(lockPath);
  return (
    <SessionIdleGuard deadline={Math.min(lock.expires, lock.lastActive + idleMs)} sessionScope={lock.sid}>
      <AppShell>{children}</AppShell>
    </SessionIdleGuard>
  );
}

