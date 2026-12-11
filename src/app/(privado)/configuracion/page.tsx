import { SubmitButton } from "@/components/ui/submit-button";
import Link from "next/link";

import { Icon } from "@/components/ui/icon";
import { signOutAction } from "@/features/auth/actions";
import { togglePaymentMethodAction } from "@/features/payment-methods/actions";
import { toggleRoleAction } from "@/features/roles/actions";
import { RoleForm } from "@/features/roles/components/role-form";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

type RoleRow = {
  id: number;
  is_active: boolean;
  name: string;
  sort_order: number;
};

export default async function SettingsPage({ searchParams }: PageProps<"/configuracion">) {
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) {
    return (
      <div className="page-stack">
        <section className="page-heading"><div><span className="eyebrow">Sistema</span><h1>Configuración</h1></div></section>
        <article className="content-card setup-notice"><Icon name="settings" size={24} /><p>{ownerResult.error}</p></article>
      </div>
    );
  }

  const supabase = await createClient();
  const [{ data, error }, methodsResult, { medio }] = await Promise.all([
    supabase
    .from("roles")
    .select("id,name,is_active,sort_order")
    .eq("band_id", ownerResult.context.bandId)
    .order("sort_order")
    .order("name"),
    supabase.from("payment_methods").select("id,name,is_active")
      .eq("band_id", ownerResult.context.bandId).order("name").order("id"),
    searchParams,
  ]);
  const roles = (data ?? []) as RoleRow[];

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <span className="eyebrow">Sistema</span>
          <h1>Configuración</h1>
          <p>Personaliza la agrupación sin alterar el historial de eventos.</p>
        </div>
        <div className="sticky-form-actions">
          <Link className="secondary-button" href="/configuracion/seguridad" prefetch={false}>Seguridad</Link>
          <Link className="secondary-button" href="/configuracion/actividad" prefetch={false}>Historial de actividad</Link>
          <Link className="secondary-button" href="#nuevo-registro">Crear rol</Link>
        </div>
      </section>

      <div className="directory-layout">
        <section className="content-card directory-results" aria-labelledby="role-list-title">
          <div className="section-heading">
            <div><span className="eyebrow">Agrupación</span><h2 id="role-list-title">Roles</h2></div>
            <span className="record-count">{roles.length}</span>
          </div>
          {error ? <p className="action-message action-message--error">No fue posible cargar los roles.</p> : null}
          <div className="record-list">
            {roles.map((role) => (
              <article className="record-row" key={role.id}>
                <div className="record-avatar" aria-hidden="true"><Icon name="users" size={18} /></div>
                <div className="record-row__body">
                  <strong>{role.name}</strong>
                  <span>{role.is_active ? "Disponible para nuevas asignaciones" : "Inactivo"}</span>
                </div>
                <form action={toggleRoleAction}>
                  <input name="roleId" type="hidden" value={role.id} />
                  <input name="nextActive" type="hidden" value={String(!role.is_active)} />
                  <SubmitButton className="quiet-button">{role.is_active ? "Desactivar" : "Activar"}</SubmitButton>
                </form>
              </article>
            ))}
          </div>
        </section>
        <article className="content-card directory-create" id="nuevo-registro"><RoleForm /></article>
      </div>

      <section className="content-card directory-results" id="medios-de-pago" aria-labelledby="payment-method-list-title">
        <div className="section-heading"><h2 id="payment-method-list-title">Medios de pago</h2></div>
        {medio === "actualizado" ? <p role="status">Medio de pago actualizado.</p> : null}
        {medio === "error" || methodsResult.error ? (
          <p className="action-message action-message--error" role="alert">
            {methodsResult.error ? "No fue posible cargar los medios de pago." : "No fue posible actualizar el medio de pago."}
          </p>
        ) : null}
        {methodsResult.data && methodsResult.data.length === 0 ? <p>No hay medios de pago configurados.</p> : null}
        <div className="record-list">
          {methodsResult.data?.map((method: { id: number; name: string; is_active: boolean }) => (
            <article className="record-row" key={method.id}>
              <div className="record-avatar" aria-hidden="true"><Icon name="wallet" size={18} /></div>
              <div className="record-row__body">
                <strong>{method.name}</strong>
                <span>{method.is_active ? "Disponible para nuevos movimientos" : "Inactivo"}</span>
              </div>
              <form action={togglePaymentMethodAction}>
                <input name="paymentMethodId" type="hidden" value={method.id} />
                <input name="nextActive" type="hidden" value={String(!method.is_active)} />
                <SubmitButton
                  aria-label={`${method.is_active ? "Desactivar" : "Activar"} ${method.name}`}
                  className="quiet-button"
                >{method.is_active ? "Desactivar" : "Activar"}</SubmitButton>
              </form>
            </article>
          ))}
        </div>
      </section>

      <section className="content-card directory-results" aria-labelledby="session-title">
        <div className="section-heading"><h2 id="session-title">Sesión</h2></div>
        <form action={signOutAction}>
          <SubmitButton className="secondary-button" pendingLabel="Cerrando sesión…">Cerrar sesión</SubmitButton>
        </form>
      </section>
    </div>
  );
}
