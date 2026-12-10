export const expiredQuoteShareMessage = "Vigencia vencida. Actualiza la cotización antes de compartirla.";

export function quotePdfFilename(quoteNumber: number, revisionNumber?: number, expired = false) {
  const code = `COT-${String(quoteNumber).padStart(6, "0")}`;
  const revision = revisionNumber ? `-R${revisionNumber}` : "";
  return `Cotizacion-${code}${revision}${expired ? "-VIGENCIA-VENCIDA" : ""}.pdf`;
}

const durationFormat = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

export function describeQuoteDuration(halfTandaUnits: number, breakMinutes: number) {
  const tandas = halfTandaUnits / 2;
  const duration = `${durationFormat.format(tandas)} ${tandas === 1 ? "tanda" : "tandas"}`;
  return breakMinutes > 0 ? `${duration} · ${breakMinutes} min de descanso` : duration;
}
