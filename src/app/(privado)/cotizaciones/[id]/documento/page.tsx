import Image from "next/image";
import { notFound } from "next/navigation";
import { isPastBogotaDate } from "@/features/home/date";
import { DocumentActions } from "@/features/quotes/components/document-actions";
import { describeQuoteDuration } from "@/features/quotes/document-file";
import { formatCop, getQuotePresentationLabels, optionalDisplayText } from "@/features/quotes/domain";
import { getPublicQuoteDocument } from "@/features/quotes/public-document";
import { requireOwnerContext } from "@/lib/auth/owner-context";

export default async function QuoteDocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ revision?: string }> }) {
  const quoteId = Number((await params).id);
  const requestedRevision = (await searchParams).revision;
  const revisionNumber = requestedRevision ? Number(requestedRevision) : undefined;
  if (!Number.isSafeInteger(quoteId) || quoteId <= 0 || (revisionNumber !== undefined && (!Number.isSafeInteger(revisionNumber) || revisionNumber <= 0))) notFound();
  const owner = await requireOwnerContext();
  const data = await getPublicQuoteDocument(quoteId, owner.bandId, revisionNumber);
  if (!data) notFound();
  const presentation = getQuotePresentationLabels(data.options.length);
  const dateFormat = new Intl.DateTimeFormat("es-CO", { dateStyle: "long", timeZone: "America/Bogota" });
  const address = optionalDisplayText(data.address);
  const expired = isPastBogotaDate(data.expiresOn);
  return <div className="quote-document-page">
    <DocumentActions key={data.revisionId} quoteId={data.quoteId} quoteNumber={data.quoteNumber} revisionNumber={data.revisionNumber} title={`Cotización COT-${data.quoteNumber}`} showPreview={Boolean(data.issuedDocumentId)} expiresOn={data.expiresOn} expired={expired} />
    <article className="quote-document">
      <header className="quote-document__header"><div><Image alt="Cristian Santiago Music" height={86} src="/brand/cristian-santiago-music.png" width={86} /><div><span>Cristian Santiago Music</span><h1>Cotización</h1></div></div><strong>COT-{String(data.quoteNumber).padStart(6, "0")}<small> · R{data.revisionNumber}</small></strong></header>
      <section className="quote-document__intro"><span>Preparada para</span><h2>{data.clientName}</h2>{data.clientPhone ? <p>{data.clientPhone}</p> : null}</section>
      <section className="quote-document__facts"><div className="quote-document__fact--primary"><span>Fecha</span><strong>{dateFormat.format(new Date(`${data.eventDate}T12:00:00`))}</strong></div><div><span>Evento</span><strong>{data.occasion}</strong></div><div><span>Hora</span><strong>{data.startsAt ? new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Bogota" }).format(new Date(data.startsAt)) : "Por acordar"}</strong></div><div><span>Lugar</span><strong>{data.venue}{address ? ` · ${address}` : ""}</strong></div></section>
      <section className={`quote-document__options${presentation.showOptionNumber ? "" : " quote-document__options--single"}`}><h2>{presentation.sectionTitle}</h2>{data.options.map((option) => <article key={option.optionNumber}><div className="quote-document__option-copy">{presentation.showOptionNumber ? <span>Opción {option.optionNumber}</span> : null}<h3>{option.name}</h3><p>{option.memberCount ? `${option.memberCount} ${option.memberCount === 1 ? "integrante" : "integrantes"} · ` : ""}{describeQuoteDuration(option.halfTandaUnits, option.breakMinutes)}</p>{option.includedServices ? <p>Incluye: {option.includedServices}</p> : null}</div><div className="quote-document__price"><span>Valor total</span><strong>{formatCop(option.priceCop)}</strong><small>{option.requiredAdvanceCop ? `Anticipo solicitado: ${formatCop(option.requiredAdvanceCop)}` : "Sin anticipo obligatorio"}</small></div>{option.customerConditions ? <p className="quote-document__option-conditions">{option.customerConditions}</p> : null}</article>)}</section>
      {data.generalConditions ? <section className="quote-document__conditions"><h2>Condiciones</h2><p>{data.generalConditions}</p></section> : null}
      <footer><p>{data.expiresOn ? `${expired ? "Vigencia vencida. Registrada hasta el" : "Válida hasta el"} ${dateFormat.format(new Date(`${data.expiresOn}T12:00:00-05:00`))}.` : "Sin fecha de vigencia registrada."}</p><strong>Cristian Santiago Music</strong></footer>
    </article>
  </div>;
}
