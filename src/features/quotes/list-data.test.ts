import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getQuoteListPage, getQuotePageNumber } from "./list-data";

function database(...responses: Response[]) {
  const requests: URL[] = [];
  const db = createClient("https://example.test", "unused-publishable-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input) => {
      requests.push(new URL(String(input)));
      const next = responses.shift();
      if (!next) throw new Error("Unexpected request");
      return next;
    } },
  });
  return { db, requests };
}

describe("quote list", () => {
  it("reads only the exact current revisions of visible quotes and uses their minimum price", async () => {
    const quotes = Array.from({ length: 26 }, (_, index) => ({
      id: 80 - index,
      status: index === 0 ? "sent" : "draft",
      current_revision_number: index === 0 ? 3 : index === 1 ? 2 : 1,
      client: index === 0 ? { name: "Cliente de prueba" } : null,
    }));
    const { db, requests } = database(Response.json(quotes), Response.json([
      { quote_id: 80, event_date: "2026-12-10", venue: "Salón vigente", occasion: "Aniversario", options: [{ price_cop: 560_000 }, { price_cop: 480_000 }] },
      { quote_id: 79, event_date: "2026-12-11", venue: "Lugar del segundo", occasion: "Boda", options: [{ price_cop: 0 }] },
    ]));

    const result = await getQuoteListPage(db, 3, 2);

    expect(requests.map(({ pathname }) => pathname)).toEqual(["/rest/v1/quotes", "/rest/v1/quote_revisions"]);
    expect(requests.map(({ searchParams }) => searchParams.get("band_id"))).toEqual(["eq.3", "eq.3"]);
    const [list, revisions] = requests.map(({ searchParams }) => searchParams);
    expect(list.get("order")).toBe("created_at.desc,id.desc");
    expect(list.get("offset")).toBe("25");
    expect(list.get("limit")).toBe("26");
    expect(revisions.get("or")).toContain("and(quote_id.eq.80,revision_number.eq.3),and(quote_id.eq.79,revision_number.eq.2)");
    expect(revisions.get("or")).not.toContain("quote_id.eq.55,");
    expect(revisions.get("select")).toContain("options:quote_options!quote_options_revision_band_fkey(price_cop)");

    expect(result.error).toBeNull();
    if (result.error) throw result.error;
    expect(result.hasNextPage).toBe(true);
    expect(result.rows.map(({ id }) => id)).toEqual(quotes.slice(0, 25).map(({ id }) => id));
    expect(result.rows[0]).toEqual({
      id: 80, status: "sent", clientName: "Cliente de prueba", eventDate: "2026-12-10", venue: "Salón vigente",
      occasion: "Aniversario", optionCount: 2, lowestPrice: 480_000,
    });
    expect(result.rows[1]).toMatchObject({ clientName: "Cliente", lowestPrice: 0, optionCount: 1 });
    expect(result.rows[2]).toMatchObject({ lowestPrice: null, optionCount: 0 });
  });

  it("skips revisions for an empty page and reports a failed revision query", async () => {
    const empty = database(Response.json([]));
    expect(await getQuoteListPage(empty.db, 3, 1)).toEqual({ error: null, hasNextPage: false, rows: [] });
    expect(empty.requests).toHaveLength(1);

    const failed = database(Response.json([{ id: 1, current_revision_number: 1 }]), Response.json({ code: "42501" }, { status: 403 }));
    expect(await getQuoteListPage(failed.db, 3, 1)).toMatchObject({ error: { code: "42501" } });
  });

  it("accepts only positive, safely representable page numbers", () => {
    expect(getQuotePageNumber("2")).toBe(2);
    for (const value of [undefined, ["2", "3"], "0", "-1", "2.5", "01", "9999999999999999999"]) {
      expect(getQuotePageNumber(value)).toBe(1);
    }
  });
});
