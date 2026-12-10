import Link from "next/link";

import { DirectoryPagination } from "@/components/ui/directory-pagination";
import { Icon } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import { toggleClientArchiveAction } from "@/features/clients/actions";
import { ClientForm } from "@/features/clients/components/client-form";
import { directorySearchMaxLength, getClientDirectory, getDirectoryFilters, type DirectorySearchParams } from "@/features/directory/data";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<DirectorySearchParams>;
}) {
  const filters = getDirectoryFilters(await searchParams);
  const { q, estado, page } = filters;
  const ownerResult = await findOwnerContext();

  if (!ownerResult.context) {
    return (
      <div className="page-stack">
        <section className="page-heading">
          <div><span className="eyebrow">Directorio</span><h1>Clientes</h1></div>
        </section>
        <article className="content-card setup-notice">
          <span className="empty-state__icon"><Icon name="settings" size={24} /></span>
          <div><h2>Termina la conexión inicial</h2><p>{ownerResult.error} Sigue la guía de configuración para crear el perfil propietario.</p></div>
        </article>
      </div>
    );
  }

  const supabase = await createClient();
  const { clients, hasNextPage, error } = await getClientDirectory(supabase, ownerResult.context.bandId, filters);

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <span className="eyebrow">Directorio</span>
          <h1>Clientes</h1>
          <p>Contactos listos para cotizar, reservar y consultar saldos.</p>
        </div>
        <Link className="secondary-button" href="#nuevo-registro">Agregar cliente</Link>
      </section>

      <div className="directory-layout">
        <section className="content-card directory-results" aria-labelledby="client-list-title">
          <div className="section-heading">
            <div><span className="eyebrow">Directorio</span><h2 id="client-list-title">{estado === "archivados" ? "Archivados" : "Clientes activos"}</h2></div>
          </div>

          <form className="filter-bar" action="/clientes" method="get">
            <label className="search-field">
              <span className="sr-only">Buscar cliente</span>
              <input defaultValue={q} name="q" maxLength={directorySearchMaxLength} placeholder="Buscar por nombre" />
            </label>
            <select aria-label="Estado" defaultValue={estado} name="estado">
              <option value="activos">Activos</option>
              <option value="archivados">Archivados</option>
            </select>
            <button className="secondary-button" type="submit">Buscar</button>
          </form>

          {error ? <p className="action-message action-message--error" role="alert">No fue posible cargar los clientes.</p> : clients.length > 0 ? (
            <div className="record-list">
              {clients.map((client) => (
                <article className="record-row" key={client.id}>
                  <div className="record-avatar" aria-hidden="true">{client.name.slice(0, 2).toLocaleUpperCase("es-CO")}</div>
                  <div className="record-row__body">
                    <strong>{client.name}</strong>
                    <span>{client.phone || "Sin teléfono"}</span>
                    {client.notes ? <small>{client.notes}</small> : null}
                  </div>
                  <form action={toggleClientArchiveAction}>
                    <input name="clientId" type="hidden" value={client.id} />
                    <SubmitButton className="quiet-button">{client.archived_at ? "Restaurar" : "Archivar"}</SubmitButton>
                  </form>
                </article>
              ))}
            </div>
          ) : page > 1 ? <p>No hay clientes en esta página.</p> : (
            <div className="empty-state empty-state--compact">
              <span className="empty-state__icon"><Icon name="users" size={24} /></span>
              <h3>{q ? "No hay coincidencias" : estado === "archivados" ? "No hay clientes archivados" : "Aún no hay clientes activos"}</h3>
              {q ? <p>Prueba otro nombre o cambia el estado.</p> : null}
            </div>
          )}
          {!error ? <DirectoryPagination path="/clientes" filters={filters} hasNextPage={hasNextPage} empty={!clients.length} /> : null}
        </section>
        <article className="content-card directory-create" id="nuevo-registro"><ClientForm /></article>
      </div>
    </div>
  );
}

