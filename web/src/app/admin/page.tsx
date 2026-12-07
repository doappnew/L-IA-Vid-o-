import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { isAdminUser, adminEmails } from "@/lib/admin";
import { configStatus } from "@/lib/config";

export const dynamic = "force-dynamic";
export const metadata = { title: "Administration · DoneStudio-AI" };

// Statistiques globales : uniquement si la clé de service est présente côté serveur (jamais au navigateur).
async function globalStats() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  const h = { apikey: key, Authorization: `Bearer ${key}` };
  const count = async (t: string) => {
    const r = await fetch(`${url}/rest/v1/${t}?select=id`, { method: "HEAD", headers: { ...h, Prefer: "count=exact" }, cache: "no-store" });
    return Number(r.headers.get("content-range")?.split("/")[1] ?? NaN);
  };
  const [projects, assets, renders] = await Promise.all([count("projects"), count("assets"), count("renders")]);
  const r = await fetch(`${url}/rest/v1/renders?select=id,status,progress,error,created_at,projects(name)&order=created_at.desc&limit=10`, { headers: h, cache: "no-store" });
  const last: { id: string; status: string; progress: number; error: string | null; created_at: string; projects: { name: string } | null }[] = r.ok ? await r.json() : [];
  return { projects, assets, renders, last };
}

export default async function Admin() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  if (!isAdminUser(data.user)) notFound(); // page invisible pour les autres comptes

  const c = configStatus();
  const stats = await globalStats().catch(() => null);
  const mark = (b: boolean) => (b ? "✓" : "✕");
  return (
    <>
      <div className="nav"><span className="logo">Done<b>Studio</b>-AI</span><Link className="btn ghost" href="/dashboard">Mes projets</Link></div>
      <main className="wrap">
        <h1>Administration</h1>
        <p className="mut">Connecté en administrateur : {data.user.email} · {adminEmails().length} administrateur(s) configuré(s)</p>
        <div className="card cfg">
          <strong>Configuration du serveur</strong>
          <ul className="mut">
            <li>{mark(c.supabase)} Supabase</li>
            <li>{mark(c.gemini)} Gemini ({c.geminiModel}) · {c.geminiSecondKey ? "2 clés" : "1 clé"}</li>
            <li>{mark(c.gemini)} Voix off ({c.ttsModel})</li>
            <li>{mark(c.github)} Rendu vidéo (GITHUB_TOKEN)</li>
            <li>{mark(Boolean(stats))} Statistiques globales (SUPABASE_SERVICE_ROLE_KEY côté serveur, facultative)</li>
          </ul>
        </div>
        {stats ? (
          <div className="card">
            <strong>Activité de tous les comptes</strong>
            <p className="mut">{stats.projects} projets · {stats.assets} fichiers · {stats.renders} rendus</p>
            <ul className="mut" style={{ paddingLeft: 18 }}>
              {stats.last.map((r) => (
                <li key={r.id}>{new Date(r.created_at).toLocaleString("fr-FR")} · {r.projects?.name ?? "?"} · {r.status}{r.status === "running" ? ` ${r.progress} %` : ""}{r.error ? ` · ${r.error.slice(0, 80)}` : ""}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="mut">Les statistiques de tous les comptes s'affichent si la variable SUPABASE_SERVICE_ROLE_KEY est ajoutée sur Render (facultatif).</p>
        )}
      </main>
    </>
  );
}
