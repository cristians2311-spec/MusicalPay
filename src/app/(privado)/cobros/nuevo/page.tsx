import Link from "next/link";

import { CollectionForm } from "@/features/collections/components/collection-form";
import { getActiveCollectionMethods, getCollectionAmounts, getCollectionEvents } from "@/features/collections/data";
import { buildCollectionAccounts } from "@/features/collections/domain";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export default async function NewCollectionPage({ searchParams }: { searchParams: Promise<{ evento?: string }> }) {
  const { evento } = await searchParams;
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) return <p>{ownerResult.error}</p>;
  const supabase = await createClient();
  const { bandId } = ownerResult.context;
  const [events, amounts, methods] = await Promise.all([
    getCollectionEvents(supabase, bandId),
    getCollectionAmounts(supabase, bandId),
    getActiveCollectionMethods(supabase, bandId),
  ]);
  const { pending } = buildCollectionAccounts(events, amounts);
  const eventOptions = pending.flatMap(({ name, events }) => events.filter((event) => event.pendingCop > 0).map(({ id, code, date, venue, pendingCop }) => ({ id, code, date, venue, pendingCop, clientName: name })));
  const initialEventId = eventOptions.find((event) => String(event.id) === evento)?.id;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  return (
    <div className="page-stack">
      <section className="page-heading"><div><span className="eyebrow">Cobros / Nuevo</span><h1>Nuevo cobro</h1><p>Registra dinero recibido y conserva el saldo correcto de cada evento.</p></div><Link className="text-link" href="/cobros">Volver</Link></section>
      {evento && !initialEventId ? <p className="action-message" role="status">Ese evento ya no tiene saldo pendiente o no está disponible.</p> : null}
      <CollectionForm key={initialEventId ?? 0} events={eventOptions} paymentMethods={methods} today={today} initialEventId={initialEventId} receiptKey={crypto.randomUUID()} />
    </div>
  );
}
