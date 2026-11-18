import type { ReactNode } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { getAuthenticatedUser } from "@/lib/auth/owner-context";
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

  return <AppShell>{children}</AppShell>;
}

