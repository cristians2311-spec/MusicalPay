"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Icon } from "@/components/ui/icon";
import {
  primaryNavigationItems,
  secondaryNavigationItems,
  type NavigationItem,
} from "@/lib/navigation";

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavigationLink({ item }: { item: NavigationItem }) {
  const pathname = usePathname();
  const active = isActive(pathname, item.href);

  return (
    <Link
      className="nav-link"
      data-active={active}
      data-compact={Boolean(item.shortLabel)}
      href={item.href}
      prefetch={false}
      aria-label={item.label}
      aria-current={active ? "page" : undefined}
    >
      <Icon name={item.icon} size={20} />
      <span className="nav-label-full">{item.label}</span>
      {item.shortLabel ? <span className="nav-label-short" aria-hidden="true">{item.shortLabel}</span> : null}
    </Link>
  );
}

export function DesktopNavigation({ secondary = false }: { secondary?: boolean }) {
  return (
    <nav className={`desktop-navigation${secondary ? " desktop-navigation--secondary" : ""}`} aria-label={secondary ? "Administración" : "Navegación principal"}>
      <div className="desktop-navigation__group">
        {(secondary ? secondaryNavigationItems : primaryNavigationItems).map((item) => (
          <NavigationLink item={item} key={item.href} />
        ))}
      </div>
    </nav>
  );
}

export function MobileNavigation() {
  const pathname = usePathname();
  const moreActive = secondaryNavigationItems.some((item) => isActive(pathname, item.href));

  return (
    <nav className="mobile-navigation" aria-label="Navegación móvil">
      {primaryNavigationItems.map((item) => (
        <NavigationLink item={item} key={item.href} />
      ))}
      <Link
        className="nav-link"
        data-active={moreActive || pathname === "/mas"}
        href="/mas"
        prefetch={false}
        aria-current={moreActive || pathname === "/mas" ? "page" : undefined}
      >
        <Icon name="menu" size={20} />
        <span>Más</span>
      </Link>
    </nav>
  );
}


