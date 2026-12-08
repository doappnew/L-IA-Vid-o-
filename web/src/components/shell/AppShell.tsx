import Link from "next/link";
import Image from "next/image";
import { NavLinks } from "./NavLinks";

/** Coque d'application : en-tête compact (mobile), menu latéral (ordinateur), barre d'onglets en bas (mobile). */
export function AppShell({ initial, children }: { initial: string; children: React.ReactNode }) {
  return (
    <div className="app">
      <aside className="side">
        <Link href="/dashboard" className="brand" aria-label="DoneStudio-AI, accueil">
          <Image src="/icon-192.png" alt="" width={40} height={40} priority />
          <span>Done<b>Studio</b></span>
        </Link>
        <NavLinks />
      </aside>
      <header className="top">
        <Link href="/dashboard" className="brand" aria-label="DoneStudio-AI, accueil">
          <Image src="/icon-192.png" alt="" width={36} height={36} priority />
          <span>Done<b>Studio</b></span>
        </Link>
        <Link href="/account" className="avatar" aria-label="Mon compte">{initial}</Link>
      </header>
      <div className="content">{children}</div>
      <div className="bottom"><NavLinks /></div>
    </div>
  );
}
