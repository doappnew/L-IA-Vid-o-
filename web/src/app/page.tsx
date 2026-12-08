import { redirect } from "next/navigation";
import { configStatus } from "@/lib/config";

export const dynamic = "force-dynamic"; // l'état de configuration est lu à chaque visite

/** Pas de page vitrine : on entre directement dans l'application (le proxy renvoie vers /login si besoin). */
export default function Home() {
  const c = configStatus();
  if (c.supabase) redirect("/dashboard");
  return (
    <main className="wrap auth">
      <h1>DoneStudio-AI</h1>
      <div className="card cfg">
        <strong>État de la configuration</strong>
        <ul className="mut">
          <li>✕ Comptes et stockage (Supabase) : NEXT_PUBLIC_SUPABASE_URL ou NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY manquante</li>
          <li>{c.gemini ? "✓" : "✕"} Analyse et Scénariste IA (Gemini, {c.geminiModel}) {c.gemini ? "configurés" : ": GEMINI_API_KEY manquante côté serveur"}</li>
          <li>{c.github ? "✓" : "✕"} Rendu vidéo MP4 (GitHub Actions) {c.github ? "configuré" : ": GITHUB_TOKEN manquante côté serveur"}</li>
        </ul>
      </div>
    </main>
  );
}
