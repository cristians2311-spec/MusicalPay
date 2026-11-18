import Link from "next/link";
import { randomUUID } from "node:crypto";

import { PaymentForm } from "@/features/payments/components/payment-form";
import { getMemberAccounts, parseMemberId } from "@/features/payments/member-account-data";
import { toPayableAccounts } from "@/features/payments/member-accounts";
import { findOwnerContext } from "@/lib/auth/owner-context";
import { createClient } from "@/lib/supabase/server";

export default async function NewPaymentPage({ searchParams }: { searchParams: Promise<{ musico?: string }> }) {
  const { musico } = await searchParams;
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) return <p>{ownerResult.error}</p>;
  const supabase = await createClient();
  const bandId = ownerResult.context.bandId;
  const [accounts, methods] = await Promise.all([
    getMemberAccounts(supabase, bandId),
    supabase.from("payment_methods").select("id,name").eq("band_id", bandId).eq("is_active", true).order("sort_order").order("name"),
  ]);
  if (methods.error) throw new Error("No se pudieron consultar los medios de pago.");
  const payable = toPayableAccounts(accounts);
  const requestedMember = typeof musico === "string" ? parseMemberId(musico) : null;
  const initialMemberId = payable.some(({ id }) => id === requestedMember) ? String(requestedMember) : "";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
  return <div className="page-stack"><section className="page-heading"><div><span className="eyebrow">Pagos / Nuevo</span><h1>Nuevo pago</h1><p>Paga varias presentaciones del mismo músico en una sola operación.</p></div><Link className="text-link" href="/pagos">Volver</Link></section><PaymentForm accounts={payable} idempotencyKey={randomUUID()} initialMemberId={initialMemberId} paymentMethods={methods.data} today={today} /></div>;
}
