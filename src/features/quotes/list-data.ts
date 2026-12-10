import "server-only";

import type { createClient } from "@/lib/supabase/server";

type Database = Awaited<ReturnType<typeof createClient>>;
type QuoteRow = {
  id: number;
  status: string;
  current_revision_number: number;
  client: { name: string } | null;
};
type RevisionRow = {
  quote_id: number;
  event_date: string;
  venue: string;
  occasion: string;
  options: { price_cop: number }[];
};

export const quotePageSize = 25;

export function getQuotePageNumber(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page * quotePageSize + 1) ? page : 1;
}

export async function getQuoteListPage(db: Database, bandId: number, page: number) {
  const offset = (page - 1) * quotePageSize;
  const { data: quotes, error: quotesError } = await db.from("quotes")
    .select("id,status,current_revision_number,client:clients!quotes_client_band_fkey(name)")
    .eq("band_id", bandId).order("created_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + quotePageSize).overrideTypes<QuoteRow[], { merge: false }>();
  if (quotesError) return { error: quotesError } as const;

  const visible = quotes.slice(0, quotePageSize);
  const revisionPairs = visible.filter(({ current_revision_number }) => current_revision_number > 0)
    .map(({ id, current_revision_number }) => `and(quote_id.eq.${id},revision_number.eq.${current_revision_number})`);
  const { data: revisions, error: revisionsError } = revisionPairs.length
    ? await db.from("quote_revisions")
      .select("quote_id,event_date,venue,occasion,options:quote_options!quote_options_revision_band_fkey(price_cop)")
      .eq("band_id", bandId).or(revisionPairs.join(",")).overrideTypes<RevisionRow[], { merge: false }>()
    : { data: [], error: null };
  if (revisionsError) return { error: revisionsError } as const;

  const revisionByQuote = new Map(revisions.map((revision) => [revision.quote_id, revision]));
  return {
    error: null,
    hasNextPage: quotes.length > quotePageSize,
    rows: visible.map(({ id, status, client }) => {
      const revision = revisionByQuote.get(id);
      const prices = revision?.options.map(({ price_cop }) => Number(price_cop)) ?? [];
      return {
        id, status, clientName: client?.name ?? "Cliente",
        eventDate: revision?.event_date,
        venue: revision?.venue,
        occasion: revision?.occasion,
        optionCount: prices.length,
        lowestPrice: prices.length ? Math.min(...prices) : null,
      };
    }),
  } as const;
}
