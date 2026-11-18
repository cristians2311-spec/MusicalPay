import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient, findOwnerContext } = vi.hoisted(() => ({ createClient: vi.fn(), findOwnerContext: vi.fn() }));
vi.mock("@/lib/auth/owner-context", () => ({ findOwnerContext }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));

import { claimDailyCollectionAlert } from "./alert-actions";

const owner = { userId: "fce81470-afe1-4bfd-a557-989cf74ba980", bandId: 12 };
const day = "2026-11-18";
const rows = (data: unknown[]) => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });

describe("aviso diario de cobros", () => {
  const request = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-19T04:59:59Z"));
    findOwnerContext.mockResolvedValue({ context: owner });
    createClient.mockResolvedValue(createSupabaseClient("http://supabase.test", "test-key", {
      global: { fetch: request }, auth: { persistSession: false, autoRefreshToken: false },
    }));
  });

  afterEach(() => vi.useRealTimers());

  it("reserva el primer aviso y evita repetirlo al abrir otra pestaña el mismo día", async () => {
    request.mockResolvedValueOnce(rows([])).mockResolvedValueOnce(rows([{ last_shown_on: day }]))
      .mockResolvedValueOnce(rows([{ last_shown_on: day }]));

    await expect(claimDailyCollectionAlert(day)).resolves.toBe(true);
    await expect(claimDailyCollectionAlert(day)).resolves.toBe(false);

    const [address, insert] = request.mock.calls[1];
    expect(new URL(String(address)).searchParams.get("on_conflict")).toBe("user_id");
    expect(insert?.method).toBe("POST");
    expect(new Headers(insert?.headers).get("prefer")).toContain("resolution=ignore-duplicates");
    expect(JSON.parse(String(insert?.body))).toEqual({ user_id: owner.userId, band_id: owner.bandId, last_shown_on: day });
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("al cambiar el día en Colombia concede el aviso a una sola solicitud concurrente", async () => {
    vi.setSystemTime(new Date("2026-11-19T05:00:00Z"));
    const nextDay = "2026-11-19";
    request.mockResolvedValueOnce(rows([{ last_shown_on: day }])).mockResolvedValueOnce(rows([{ last_shown_on: day }]))
      .mockResolvedValueOnce(rows([{ last_shown_on: nextDay }])).mockResolvedValueOnce(rows([]));

    const outcomes = await Promise.all([claimDailyCollectionAlert(nextDay), claimDailyCollectionAlert(nextDay)]);
    expect(outcomes.filter(Boolean)).toHaveLength(1);

    const [address, update] = request.mock.calls[2];
    const filters = new URL(String(address)).searchParams;
    expect(update?.method).toBe("PATCH");
    expect(filters.get("user_id")).toBe(`eq.${owner.userId}`);
    expect(filters.get("band_id")).toBe(`eq.${owner.bandId}`);
    expect(filters.get("or")).toBe(`(last_shown_on.is.null,last_shown_on.lt.${nextDay})`);
  });

  it("omite las visitas sin sesión autorizada y las páginas que se abrieron en otro día", async () => {
    await expect(claimDailyCollectionAlert("2026-11-19")).resolves.toBe(false);
    findOwnerContext.mockResolvedValueOnce({ context: null });
    await expect(claimDailyCollectionAlert(day)).resolves.toBe(false);
    expect(request).not.toHaveBeenCalled();
  });
});
