import Link from "next/link";
import { STUDIOS, openTo } from "@/lib/studios";
import { Icon } from "./Icon";

/** Grille des studios : texte aligné à gauche, bouton rond collé au titre ; studios non prêts grisés. */
export function StudioGrid({ isAdmin = false, open = [] }: { isAdmin?: boolean; open?: readonly string[] }) {
  return (
    <div className="studio-grid">
      {STUDIOS.map((st) => ({ ...st, available: openTo(st, isAdmin, open) })).map((s) => (
        <article key={s.id} id={s.id} className={`studio-card${s.available ? "" : " off"}`} aria-disabled={!s.available || undefined}>
          <div className="studio-ico"><Icon name={s.id} size={22} /></div>
          <div className="studio-head">
            <h2>{s.label}</h2>
            {s.available
              ? <Link className="pill go" href={`/projects/new?studio=${s.id}`} aria-label={`Démarrer : ${s.label}`}>Démarrer <Icon name="arrow" size={16} /></Link>
              : <span className="pill soon" aria-label={`${s.label} : bientôt disponible`}>Bientôt</span>}
          </div>
          <p>{s.description}</p>
        </article>
      ))}
    </div>
  );
}
