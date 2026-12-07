import Link from "next/link";
import { configStatus } from "@/lib/config";

export const dynamic = "force-dynamic"; // l'état de configuration est lu à chaque visite

export default function Home() {
  const c = configStatus();
  return (
    <>
      <div className="nav"><span className="logo">Demo<b>Studio</b> AI</span>
        <Link className="btn ghost" href="/login">Connexion</Link></div>
      <main className="wrap hero">
        <h1>Votre vidéo de démonstration, sans savoir monter.</h1>
        <p className="mut">Décrivez votre application, importez vos captures d'écran et enregistrements :
          DemoStudio AI prépare le scénario, la voix et le montage.</p>
        {c.supabase
          ? <Link className="btn" href="/login">Commencer gratuitement</Link>
          : <p className="err">Supabase n'est pas configuré : les comptes et projets sont indisponibles.</p>}
        <div className="card cfg">
          <strong>État de la configuration</strong>
          <ul className="mut">
            <li>{c.supabase ? "✓" : "✕"} Comptes et stockage (Supabase) {c.supabase ? "configurés" : ": NEXT_PUBLIC_SUPABASE_URL ou NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY manquante"}</li>
            <li>{c.gemini ? "✓" : "✕"} Analyse et Scénariste IA (Gemini, {c.geminiModel}) {c.gemini ? "configurés" : ": GEMINI_API_KEY manquante côté serveur"}</li>
            <li>{c.geminiSecondKey ? "✓ Deuxième clé Gemini présente (relais en cas de limite)" : "– Deuxième clé Gemini absente (facultative)"}</li>
            <li>{c.gemini ? "✓" : "✕"} Voix off (Gemini TTS, {c.ttsModel}) {c.gemini ? "configurée" : ": GEMINI_API_KEY manquante côté serveur"}</li>
            <li>{c.github ? "✓" : "✕"} Rendu vidéo MP4 (GitHub Actions) {c.github ? "configuré" : ": GITHUB_TOKEN manquante côté serveur"}</li>
          </ul>
        </div>
      </main>
    </>
  );
}
