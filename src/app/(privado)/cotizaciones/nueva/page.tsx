import { QuoteForm } from "@/features/quotes/components/quote-form";
import { getQuoteFormData } from "@/features/quotes/form-data";
import { findOwnerContext } from "@/lib/auth/owner-context";

export default async function NewQuotePage() {
  const ownerResult = await findOwnerContext();
  if (!ownerResult.context) {
    return <div className="content-card"><p>{ownerResult.error}</p></div>;
  }

  const data = await getQuoteFormData(ownerResult.context.bandId);

  return (
    <div className="page-stack quote-create-page">
      <section className="page-heading">
        <div>
          <span className="eyebrow">Cotizaciones / Nuevo borrador</span>
          <h1>Nueva cotización</h1>
          <p>Presupuesta músicos y gastos, decide el precio y prepara tu propuesta.</p>
        </div>
      </section>
      <QuoteForm data={data} />
    </div>
  );
}
