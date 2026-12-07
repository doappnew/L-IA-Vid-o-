import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { geminiConfigured } from "@/lib/gemini";
import { MediaManager, type AssetRow } from "@/components/MediaManager";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: p } = await sb.from("projects").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  const { data: assets } = await sb.from("assets")
    .select("id,kind,filename,storage_path,size_bytes,position,analysis").eq("project_id", id).order("position");

  return (
    <main className="wrap">
      <Link className="mut" href="/dashboard">← Mes projets</Link>
      <h1>{p.name}</h1>
      <div className="card">
        <p className="mut">{p.duration_sec} s · {p.language.toUpperCase()} · {p.style}</p>
        {p.description && <p>{p.description}</p>}
        {p.objective && <p><strong>Objectif :</strong> {p.objective}</p>}
        {p.prompt && <p><strong>Demande :</strong> {p.prompt}</p>}
      </div>
      <MediaManager projectId={id} assets={(assets ?? []) as AssetRow[]} geminiConfigured={geminiConfigured()} />
      <div className="card">
        <h2>Prochaine étape</h2>
        <p className="mut">Le storyboard (Phase 4) n'est pas encore disponible. Rien n'est simulé.</p>
      </div>
    </main>
  );
}
