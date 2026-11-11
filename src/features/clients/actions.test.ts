import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireOwnerContext, from, revalidatePath } = vi.hoisted(() => ({
  requireOwnerContext: vi.fn(), from: vi.fn(), revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("@/lib/auth/owner-context", () => ({ requireOwnerContext }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));

import { createClientAction } from "./actions";

function clientForm(phone: string) {
  const data = new FormData();
  data.set("name", "  Laura Martínez  ");
  data.set("phone", phone);
  data.set("notes", "");
  data.set("band_id", "999");
  return data;
}

describe("guardar y seleccionar un cliente", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireOwnerContext.mockResolvedValue({ bandId: 7 });
  });

  it("devuelve el cliente guardado con el ID necesario para seleccionarlo en la cotización", async () => {
    const client = { id: 21, name: "Laura Martínez", phone: "300 123 4567" };
    const single = vi.fn().mockResolvedValue({ data: client, error: null });
    const select = vi.fn().mockReturnValue({ single });
    const insert = vi.fn().mockReturnValue({ select });
    from.mockReturnValue({ insert });

    const result = await createClientAction({ status: "idle", message: "" }, clientForm(client.phone));

    expect(result).toMatchObject({ status: "success", client });
    expect(insert).toHaveBeenCalledExactlyOnceWith({ band_id: 7, name: client.name, phone: client.phone, normalized_phone: "+573001234567", notes: null });
    expect(revalidatePath).toHaveBeenCalledWith("/clientes");
  });

  it("rechaza un teléfono inválido sin guardar el cliente", async () => {
    const result = await createClientAction({ status: "idle", message: "" }, clientForm("1234567"));

    expect(result).toMatchObject({ status: "error", errors: { phone: expect.any(Array) } });
    expect(from).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
