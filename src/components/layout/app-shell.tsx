import type { ReactNode } from "react";

import { Brand } from "@/components/brand/brand";
import { DesktopNavigation, MobileNavigation } from "@/components/layout/app-navigation";
import { Icon } from "@/components/ui/icon";

type AppShellProps = {
  children: ReactNode;
};

export function AppShell({ children }: AppShellProps) {
  const today = new Intl.DateTimeFormat("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "America/Bogota",
  }).format(new Date());

  return (
    <div className="app-shell">
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      <div className="app-stage">
        <header className="app-header">
          <Brand />
          <DesktopNavigation />
          <div className="app-header__account">
            <a className="icon-button" href="/inicio#pendientes" aria-label="Ver pendientes">
              <Icon name="bell" size={20} />
            </a>
            <span className="avatar" aria-hidden="true">
              CS
            </span>
            <span className="account-copy">
              <strong>Cristian Santiago</strong>
              <small>Administrador</small>
            </span>
          </div>
        </header>
        <div className="app-subnav"><DesktopNavigation secondary /><span className="app-header__date">{today}</span></div>
        <main className="app-content" id="contenido" tabIndex={-1}>{children}</main>
      </div>

      <MobileNavigation />
    </div>
  );
}

