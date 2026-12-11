// Presentation helpers can be used by client forms without loading validation schemas.
export function formatCop(value: number | string) {
  const amount = typeof value === "string" ? Number(value) : value;
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(amount);
}

const paymentDateFormat = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "America/Bogota" });

export function formatPaymentDate(date: string) {
  return paymentDateFormat.format(new Date(`${date}T12:00:00-05:00`));
}
