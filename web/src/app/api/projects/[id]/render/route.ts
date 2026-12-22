import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { dispatchRender, githubConfigured } from "@/lib/github";

const STALE_MIN = 15; // une demande jamais démarrée après 15 min est signalée

type Kind = "final" | "preview";
async function latest(sb: Awaited<ReturnType<typeof supabaseServer>>, id: string, kind: Kind = "final") {
  const { data } = await sb.from("renders").select("id,status,progress,output_path,error,created_at,kind")
    .eq("project_id", id).eq("kind", kind).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data;
}
async function withUrl(sb: Awaited<ReturnType<typeof supabaseServer>>, id: string, r: Awaited<ReturnType<typeof latest>>) {
  if (!r) return { render: null, url: null, controlUrl: null };
  let url: string | null = null, controlUrl: string | null = null;
  if (r.status === "done" && r.output_path) {
    const { data } = await sb.storage.from("media").createSignedUrl(r.output_path, 3600, r.kind === "preview" ? undefined : { download: `demo-${id.slice(0, 8)}.mp4` });
    url = data?.signedUrl ?? null;
    // Vidéo de contrôle du détourage, présente seulement si l'utilisateur l'a demandée.
    if (r.kind !== "preview") controlUrl = (await sb.storage.from("media").createSignedUrl(r.output_path.replace(/\.mp4$/, "-controle.mp4"), 3600)).data?.signedUrl ?? null;
  }
  const stale = r.status === "queued" && Date.now() - new Date(r.created_at).getTime() > STALE_MIN * 60_000;
  return { render: { ...r, stale }, url, controlUrl };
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
  const { data: project } = await sb.from("projects").select("studio").eq("id", id).maybeSingle();
  if (project?.studio === "demo" && kind === "preview") return NextResponse.json({ error: "Aperçu non disponible pour ce studio." }, { status: 400 });

  // La base vérifie tout d'un seul bloc : propriétaire, studio ouvert, montage validé, rendu en cours, limite de la formule.
  const { data, error } = await sb.rpc("start_render", { p_project: id, p_kind: kind });
  const r = data as { status: number; error?: string; id?: string } | null;
  if (error || !r) return NextResponse.json({ error: "Demande impossible pour le moment. Réessayez dans un instant." }, { status: 503 });
  if (!r.id) return NextResponse.json({ error: r.error }, { status: r.status });
  try {
    await dispatchRender(id, r.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "échec du lancement";
    await sb.rpc("cancel_render", { p_render: r.id, p_error: msg }); // la vidéo est recréditée
    return NextResponse.json({ error: msg }, { status: 502 });
  }
  return NextResponse.json({ renderId: r.id });
}
