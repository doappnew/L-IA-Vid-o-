import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { dispatchRender, githubConfigured } from "@/lib/github";

const STALE_MIN = 15; // une demande jamais démarrée après 15 min est signalée

async function latest(sb: Awaited<ReturnType<typeof supabaseServer>>, id: string) {
  const { data } = await sb.from("renders").select("id,status,progress,output_path,error,created_at")
    .eq("project_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data;
}

/** État du dernier rendu ; lien de téléchargement signé (1 h) quand il est terminé. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const r = await latest(sb, id);
  if (!r) return NextResponse.json({ render: null, configured: githubConfigured() });
  let url: string | null = null;
  if (r.status === "done" && r.output_path) {
    const { data } = await sb.storage.from("media").createSignedUrl(r.output_path, 3600, { download: `demo-${id.slice(0, 8)}.mp4` });
    url = data?.signedUrl ?? null;
  }
  const stale = r.status === "queued" && Date.now() - new Date(r.created_at).getTime() > STALE_MIN * 60_000;
  return NextResponse.json({ render: { ...r, stale }, url, configured: githubConfigured() });
}

/** Crée une demande de rendu puis lance le workflow GitHub Actions. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!githubConfigured())
    return NextResponse.json({ error: "Rendu vidéo non configuré : GITHUB_TOKEN absente côté serveur (variable Render)." }, { status: 503 });
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  const { data: project } = await sb.from("projects").select("id").eq("id", id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  const { data: sbRow } = await sb.from("storyboards").select("id").eq("project_id", id).eq("validated", true)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  if (!sbRow) return NextResponse.json({ error: "Validez d'abord le storyboard (bouton « Valider le storyboard »)." }, { status: 409 });
  const prev = await latest(sb, id);
  if (prev && (prev.status === "running" || (prev.status === "queued" && Date.now() - new Date(prev.created_at).getTime() < STALE_MIN * 60_000)))
    return NextResponse.json({ error: "Un rendu est déjà en cours pour ce projet." }, { status: 409 });

  const { data: row, error } = await sb.from("renders")
    .insert({ project_id: id, user_id: auth.user.id, storyboard_id: sbRow.id, status: "queued", progress: 0 }).select("id").single();
  if (error || !row) return NextResponse.json({ error: `Enregistrement impossible : ${error?.message ?? "aucune ligne"}` }, { status: 500 });
  try {
    await dispatchRender(id, row.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "échec du lancement";
    await sb.from("renders").update({ status: "failed", error: msg }).eq("id", row.id);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
  return NextResponse.json({ renderId: row.id });
}
