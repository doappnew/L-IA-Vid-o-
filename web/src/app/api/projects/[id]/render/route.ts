import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { dispatchRender, githubConfigured } from "@/lib/github";
import { isAdminUser } from "@/lib/admin";

const STALE_MIN = 15; // une demande jamais démarrée après 15 min est signalée

type Kind = "final" | "preview";
async function latest(sb: Awaited<ReturnType<typeof supabaseServer>>, id: string, kind: Kind = "final") {
  const { data } = await sb.from("renders").select("id,status,progress,output_path,error,created_at,kind")
    .eq("project_id", id).eq("kind", kind).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data;
}
async function withUrl(sb: Awaited<ReturnType<typeof supabaseServer>>, id: string, r: Awaited<ReturnType<typeof latest>>) {
  if (!r) return { render: null, url: null };
  let url: string | null = null;
  if (r.status === "done" && r.output_path) {
    const { data } = await sb.storage.from("media").createSignedUrl(r.output_path, 3600, r.kind === "preview" ? undefined : { download: `demo-${id.slice(0, 8)}.mp4` });
    url = data?.signedUrl ?? null;
  }
  const stale = r.status === "queued" && Date.now() - new Date(r.created_at).getTime() > STALE_MIN * 60_000;
  return { render: { ...r, stale }, url };
}

/** État du dernier rendu (et du dernier aperçu) ; lien signé (1 h) quand il est terminé. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const final = await withUrl(sb, id, await latest(sb, id, "final"));
  const preview = await withUrl(sb, id, await latest(sb, id, "preview"));
  return NextResponse.json({ ...final, preview: preview.render, previewUrl: preview.url, configured: githubConfigured() });
}

/** Crée une demande de rendu puis lance le workflow GitHub Actions. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const kind: Kind = body?.kind === "preview" ? "preview" : "final";
  if (!githubConfigured())
    return NextResponse.json({ error: "Rendu vidéo non configuré : GITHUB_TOKEN absente côté serveur (variable Render)." }, { status: 503 });
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  const { data: project } = await sb.from("projects").select("id,studio").eq("id", id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  const studio = project.studio ?? "demo";
  if (studio !== "demo" && !isAdminUser(auth.user)) return NextResponse.json({ error: "Studio réservé aux administrateurs pour le moment." }, { status: 403 });
  if (studio === "demo" && kind === "preview") return NextResponse.json({ error: "Aperçu non disponible pour ce studio." }, { status: 400 });
  const { data: sbRow } = await sb.from("storyboards").select("id").eq("project_id", id).eq("validated", true)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  if (!sbRow) return NextResponse.json({ error: studio === "demo" ? "Validez d'abord le storyboard (bouton « Valider le storyboard »)." : "Validez d'abord le montage (bouton « Valider »)." }, { status: 409 });
  const prev = await latest(sb, id, kind);
  if (prev && (prev.status === "running" || (prev.status === "queued" && Date.now() - new Date(prev.created_at).getTime() < STALE_MIN * 60_000)))
    return NextResponse.json({ error: "Un rendu est déjà en cours pour ce projet." }, { status: 409 });

  const { data: row, error } = await sb.from("renders")
    .insert({ project_id: id, user_id: auth.user.id, storyboard_id: sbRow.id, status: "queued", progress: 0, kind }).select("id").single();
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
