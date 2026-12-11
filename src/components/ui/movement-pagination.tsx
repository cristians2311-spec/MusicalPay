import Link from "next/link";
import type { MovementPage } from "@/lib/movement-history";

export function MovementPagination({ path, label, older, newer, reset }: Pick<MovementPage<unknown>, "older" | "newer"> & {
  path: "/cobros" | "/pagos";
  label: string;
  reset: boolean;
}) {
  if (!older && !newer && !reset) return null;

  return (
    <nav className="quote-revision-links" aria-label={label}>
      {newer ? (
        <Link className="text-link" href={`${path}?despues=${encodeURIComponent(`${newer.date}:${newer.id}`)}#historial`} prefetch={false}>
          Más recientes
        </Link>
      ) : reset ? (
        <Link className="text-link" href={`${path}?historial=1#historial`} prefetch={false}>Ver últimos movimientos</Link>
      ) : null}
      {older ? (
        <Link className="text-link" href={`${path}?antes=${encodeURIComponent(`${older.date}:${older.id}`)}#historial`} prefetch={false}>
          Más antiguos
        </Link>
      ) : null}
    </nav>
  );
}
