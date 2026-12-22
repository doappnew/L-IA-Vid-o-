import Link from "next/link";
import { getSettings, type Settings } from "@/lib/account";

export const LEGAL_DATE = "22 décembre 2026";

/** Page légale publique ; l'identité et le contact viennent de l'espace administrateur. */
export async function LegalPage({ title, children }: { title: string; children: (s: Settings, contact: string) => React.ReactNode }) {
  const s = await getSettings();
  const contact = [s.contact_email, s.contact_phone].filter(Boolean).join(" · ") || "coordonnées bientôt affichées ici";
  return (
    <main className="wrap legal">
      <p className="mut"><Link href="/">← DoneStudio-AI</Link></p>
      <h1>{title}</h1>
      <p className="mut">Dernière mise à jour : {LEGAL_DATE}</p>
      {children(s, contact)}
      <h2>Contact</h2>
      <p>{[s.publisher, s.country].filter(Boolean).join(", ") || "DoneStudio-AI"} · {contact}</p>
    </main>
  );
}
