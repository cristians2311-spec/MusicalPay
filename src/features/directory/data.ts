import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Database = Awaited<ReturnType<typeof createClient>>;
export type DirectoryPath = "/clientes" | "/musicos";
export type DirectoryFilters = { q: string; estado: "activos" | "archivados"; page: number };
export type DirectorySearchParams = { q?: string | string[]; estado?: string | string[]; pagina?: string | string[] };

type Contact = { id: number; name: string; phone: string | null; archived_at: string | null };
type Client = Contact & { notes: string | null };
type Member = Contact & {
  nickname: string | null;
  is_owner_profile: boolean;
  assignments: { role_id: number }[];
};
type Role = { id: number; name: string };

const pageSize = 25;
export const directorySearchMaxLength = 160;

export function getDirectoryFilters({ q, estado, pagina }: DirectorySearchParams): DirectoryFilters {
  const number = typeof pagina === "string" && /^[1-9]\d*$/.test(pagina) ? Number(pagina) : 1;
  const page = Number.isSafeInteger((number + 1) * pageSize) ? number : 1;
  const search = typeof q === "string" ? q.replaceAll("\0", "").trim() : "";
  return {
    q: Array.from(search).slice(0, directorySearchMaxLength).join(""),
    estado: estado === "archivados" ? "archivados" : "activos",
    page,
  };
}

export function directoryPageHref(path: DirectoryPath, filters: DirectoryFilters, page: number) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.estado === "archivados") params.set("estado", filters.estado);
  if (page > 1) params.set("pagina", String(page));
  return params.size ? `${path}?${params}` : path;
}

function directoryQuery(db: Database, table: "clients" | "members", columns: string, bandId: number, filters: DirectoryFilters) {
  const offset = (filters.page - 1) * pageSize;
  const query = db.from(table).select(columns).eq("band_id", bandId);
  if (filters.estado === "archivados") query.not("archived_at", "is", null);
  else query.is("archived_at", null);
  if (filters.q) {
    // Escape regex syntax so imatch searches a literal fragment regardless of case.
    const literal = filters.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.filter("name", "imatch", literal);
  }
  if (table === "members") query.order("is_owner_profile", { ascending: false });
  return query.order("name").order("id").range(offset, offset + pageSize);
}

export async function getClientDirectory(db: Database, bandId: number, filters: DirectoryFilters) {
  const { data, error } = await directoryQuery(db, "clients", "id,name,phone,notes,archived_at", bandId, filters)
    .overrideTypes<Client[], { merge: false }>();
  return { clients: data?.slice(0, pageSize) ?? [], hasNextPage: (data?.length ?? 0) > pageSize, error };
}

export async function getMemberDirectory(db: Database, bandId: number, filters: DirectoryFilters) {
  const [memberResult, roleResult] = await Promise.all([
    directoryQuery(db, "members", "id,name,nickname,phone,is_owner_profile,archived_at,assignments:member_roles!member_roles_member_band_fkey(role_id)", bandId, filters)
      .overrideTypes<Member[], { merge: false }>(),
    db.from("roles").select("id,name").eq("band_id", bandId).eq("is_active", true)
      .order("sort_order").order("name").order("id").overrideTypes<Role[], { merge: false }>(),
  ]);
  const roles = roleResult.data ?? [];
  const activeNames = new Map(roles.map(({ id, name }) => [Number(id), name]));
  const members = (memberResult.data ?? []).slice(0, pageSize).map(({ assignments, ...member }) => ({
    ...member,
    roleNames: assignments.flatMap(({ role_id }) => activeNames.get(Number(role_id)) ?? []),
  }));
  return { members, roles, hasNextPage: (memberResult.data?.length ?? 0) > pageSize, error: memberResult.error || roleResult.error };
}
