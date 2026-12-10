import Link from "next/link";

import { directoryPageHref, type DirectoryFilters, type DirectoryPath } from "@/features/directory/data";

export function DirectoryPagination({ path, filters, hasNextPage, empty }: {
  path: DirectoryPath;
  filters: DirectoryFilters;
  hasNextPage: boolean;
  empty: boolean;
}) {
  const { page } = filters;
  if (page === 1 && !hasNextPage) return null;

  return (
    <nav className="quote-revision-links" aria-label={path === "/clientes" ? "Páginas de clientes" : "Páginas de músicos"}>
      {empty && page > 2 ? <Link className="text-link" href={directoryPageHref(path, filters, 1)} prefetch={false}>Primera página</Link> : null}
      {page > 1 ? <Link className="text-link" href={directoryPageHref(path, filters, page - 1)} prefetch={false}>Página anterior</Link> : null}
      <span>Página {page}</span>
      {hasNextPage ? <Link className="text-link" href={directoryPageHref(path, filters, page + 1)} prefetch={false}>Página siguiente</Link> : null}
    </nav>
  );
}
