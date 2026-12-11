import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireOwnerContext, from, revalidatePath } = vi.hoisted(() => ({
  requireOwnerContext: vi.fn(), from: vi.fn(), revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/auth/owner-context", () => ({ requireOwnerContext }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));

import { createMemberAction } from "./actions";

function memberForm() {
  const form = new FormData();
  form.set("name", "  Diego Ortiz  ");
  form.set("nickname", "");
  form.set("phone", "");
  form.set("notes", "");
  form.append("roleIds", "2");
  form.append("roleIds", "4");
  return form;
}

describe("registro de músicos para la cotización", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireOwnerContext.mockResolvedValue({ bandId: 7 });
  });

  it("devuelve el músico recién guardado con todos los roles de su fila", async () => {
    const lookup = vi.fn().mockResolvedValue({ data: [{ id: 2 }, { id: 4 }], error: null });
    const roles = { select: vi.fn(), eq: vi.fn(), in: lookup };
    roles.select.mockReturnValue(roles);
    roles.eq.mockReturnValue(roles);
    const insertMember = vi.fn().mockReturnValue({ select: () => ({ single: async () => ({ data: { id: 21, name: "Diego Ortiz" }, error: null }) }) });
    const insertRoles = vi.fn().mockResolvedValue({ error: null });
    const tables: Record<string, unknown> = { roles, members: { insert: insertMember }, member_roles: { insert: insertRoles } };
    from.mockImplementation((table: string) => tables[table]);

    const result = await createMemberAction({ status: "idle", message: "" }, memberForm());

    expect(result).toMatchObject({ status: "success", member: { id: 21, name: "Diego Ortiz", roleIds: [2, 4] } });
    expect(roles.eq).toHaveBeenCalledWith("band_id", 7);
    expect(insertRoles).toHaveBeenCalledWith([{ band_id: 7, member_id: 21, role_id: 2 }, { band_id: 7, member_id: 21, role_id: 4 }]);
    expect(revalidatePath).toHaveBeenCalledWith("/musicos");
  });
});
