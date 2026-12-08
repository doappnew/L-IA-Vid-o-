"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV, activeTab } from "@/lib/nav";
import { Icon } from "./Icon";

/** Liens de navigation : barre fixe en bas sur mobile, menu latéral sur ordinateur (même composant, CSS différent). */
export function NavLinks() {
  const active = activeTab(usePathname() ?? "");
  return (
    <nav className="tabs" aria-label="Navigation principale">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} className="tab" aria-current={active === n.href ? "page" : undefined}>
          <Icon name={n.icon} /><span>{n.label}</span>
        </Link>
      ))}
    </nav>
  );
}
