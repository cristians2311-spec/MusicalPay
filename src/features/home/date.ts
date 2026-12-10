const colombianDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Bogota", year: "numeric", month: "2-digit", day: "2-digit",
});

export function getBogotaDate(now = new Date()) {
  return colombianDate.format(now);
}

export function isPastBogotaDate(date: string | null | undefined, now = new Date()) {
  return Boolean(date && date < getBogotaDate(now));
}
