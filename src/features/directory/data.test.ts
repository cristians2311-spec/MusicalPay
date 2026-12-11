import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { directoryPageHref, getClientDirectory, getDirectoryFilters, getMemberDirectory } from "./data";

function database(tables: Record<string, unknown[]>) {
  const requests: URL[] = [];
  const db = createClient("https://example.test", "unused-publishable-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input) => {
      const url = new URL(String(input));
      requests.push(url);
      const rows = tables[url.pathname];
      if (!rows) throw new Error(`Unexpected table: ${url.pathname}`);
      return Response.json(rows);
    } },
  });
  return { db, requests };
}

describe("directorios", () => {
  it("acota la lectura, ordena nombres repetidos y busca los signos como texto literal", async () => {
    const contacts = Array.from({ length: 26 }, (_, index) => ({
      id: 100 + index, name: "Ángel (N.) [50%]_*", phone: null, notes: null, archived_at: "2026-12-09T00:00:00Z",
    }));
    const { db, requests } = database({ "/rest/v1/clients": contacts });
    const filters = getDirectoryFilters({ q: " Ángel (N.) [50%]_* ", estado: "archivados", pagina: "2" });
    const result = await getClientDirectory(db, 7, filters);
    const [{ searchParams }] = requests;
    expect(searchParams.get("band_id")).toBe("eq.7");
    expect(searchParams.get("archived_at")).toBe("not.is.null");
    expect(searchParams.get("order")).toBe("name.asc,id.asc");
    expect(searchParams.get("name")).toBe(String.raw`imatch.Ángel \(N\.\) \[50%\]_\*`);
    expect(searchParams.get("offset")).toBe("25");
    expect(searchParams.get("limit")).toBe("26");
    expect(result).toEqual({ clients: contacts.slice(0, 25), hasNextPage: true, error: null });
  });

  it("mantiene al propietario primero y obtiene solo las asignaciones de la página", async () => {
    const member = {
      id: 8, name: "Propietario", nickname: null, phone: null, archived_at: null, is_owner_profile: true,
      assignments: [{ role_id: 12 }, { role_id: 13 }],
    };
    const { db, requests } = database({ "/rest/v1/members": [member], "/rest/v1/roles": [{ id: 12, name: "Voz" }] });
    const result = await getMemberDirectory(db, 7, getDirectoryFilters({}));
    expect(requests.map(({ pathname }) => pathname).sort()).toEqual(["/rest/v1/members", "/rest/v1/roles"]);
    const query = requests.find(({ pathname }) => pathname === "/rest/v1/members")!.searchParams;
    expect(query.get("order")).toBe("is_owner_profile.desc,name.asc,id.asc");
    expect(query.get("select")).toContain("assignments:member_roles!member_roles_member_band_fkey(role_id)");
    expect(query.get("archived_at")).toBe("is.null");
    expect(result.members).toMatchObject([{ id: member.id, is_owner_profile: true, roleNames: ["Voz"] }]);
    expect(result.members[0]).not.toHaveProperty("assignments");
    expect(result.hasNextPage).toBe(false);
  });

  it("conserva nombre y estado al volver a otra página y normaliza parámetros inválidos", () => {
    const filters = getDirectoryFilters({ q: "María & José", estado: "archivados", pagina: "3" });
    expect(directoryPageHref("/musicos", filters, 1)).toBe("/musicos?q=Mar%C3%ADa+%26+Jos%C3%A9&estado=archivados");
    expect(directoryPageHref("/musicos", filters, 2)).toBe("/musicos?q=Mar%C3%ADa+%26+Jos%C3%A9&estado=archivados&pagina=2");
    expect(getDirectoryFilters({ q: ["Ana", "José"], estado: "otro", pagina: "111111111111111111" }))
      .toEqual({ q: "", estado: "activos", page: 1 });
  });
});
