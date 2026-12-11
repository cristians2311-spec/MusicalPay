import Link from "next/link";

import { DirectoryPagination } from "@/components/ui/directory-pagination";
import { Icon } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import { directorySearchMaxLength, getDirectoryFilters, getMemberDirectory, type DirectorySearchParams } from "@/features/directory/data";
import { toggleMemberArchiveAction } from "@/features/members/actions";
import { MemberForm } from "@/features/members/components/member-form";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export default async function MusiciansPage({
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
          <div><span className="eyebrow">Equipo</span><h1>Músicos</h1></div>
        </section>
        <article className="content-card setup-notice">
          <span className="empty-state__icon"><Icon name="settings" size={24} /></span>
          <div><h2>Termina la conexión inicial</h2><p>{ownerResult.error} Sigue la guía de configuración para crear el perfil propietario.</p></div>
        </article>
      </div>
    );
  }

  const supabase = await createClient();
  const { members, roles, hasNextPage, error } = await getMemberDirectory(supabase, ownerResult.context.bandId, filters);

  return (
    <div className="page-stack">
      <section className="page-heading">
        <div>
          <span className="eyebrow">Equipo</span>
          <h1>Músicos</h1>
          <p>Organiza las personas disponibles y los roles que pueden cubrir.</p>
        </div>
        <Link className="secondary-button" href="#nuevo-registro">Agregar músico</Link>
      </section>

      <div className="directory-layout">
        <section className="content-card directory-results" aria-labelledby="member-list-title">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Agrupación</span>
              <h2 id="member-list-title">
                {estado === "archivados" ? "Músicos archivados" : "Músicos activos"}
              </h2>
            </div>
          </div>

          <form className="filter-bar" action="/musicos" method="get">
            <label className="search-field">
              <span className="sr-only">Buscar músico</span>
              <input defaultValue={q} name="q" maxLength={directorySearchMaxLength} placeholder="Buscar por nombre" />
            </label>
            <select aria-label="Estado" defaultValue={estado} name="estado">
              <option value="activos">Activos</option>
              <option value="archivados">Archivados</option>
            </select>
            <button className="secondary-button" type="submit">Buscar</button>
          </form>

          {error ? (
            <p className="action-message action-message--error" role="alert">
              No fue posible cargar los músicos y sus roles.
            </p>
          ) : null}
          {!error && roles.length === 0 ? (
            <p className="action-message action-message--error">
              No hay roles activos. Configura al menos uno antes de agregar músicos.
            </p>
          ) : null}
          {members.length > 0 ? (
            <div className="record-list">
              {members.map((member) => (
                <article className="record-row" key={member.id}>
                  <div className="record-avatar" aria-hidden="true">
                    {member.name.slice(0, 2).toLocaleUpperCase("es-CO")}
                  </div>
                  <div className="record-row__body">
                    <strong>{member.name}{member.nickname ? ` · ${member.nickname}` : ""}</strong>
                    <span>{member.phone || "Sin teléfono"}</span>
                    <small>{member.roleNames.length ? member.roleNames.join(" · ") : "Sin roles"}</small>
                  </div>
                  {member.is_owner_profile ? (
                    <span className="record-badge">Propietario</span>
                  ) : (
                    <form action={toggleMemberArchiveAction}>
                      <input name="memberId" type="hidden" value={member.id} />
                      <SubmitButton className="quiet-button">
                        {member.archived_at ? "Restaurar" : "Archivar"}
                      </SubmitButton>
                    </form>
                  )}
                </article>
              ))}
            </div>
          ) : !error && (page > 1 ? <p>No hay músicos en esta página.</p> : (
            <div className="empty-state empty-state--compact">
              <span className="empty-state__icon"><Icon name="users" size={24} /></span>
              <h3>{q ? "No hay coincidencias" : estado === "archivados" ? "No hay músicos archivados" : "Aún no hay músicos activos"}</h3>
              {q ? <p>Prueba otro nombre o cambia el estado.</p> : null}
            </div>
          ))}
          {!error ? <DirectoryPagination path="/musicos" filters={filters} hasNextPage={hasNextPage} empty={!members.length} /> : null}
        </section>
        <article className="content-card directory-create" id="nuevo-registro">
          <MemberForm roles={roles} />
        </article>
      </div>
    </div>
  );
}
