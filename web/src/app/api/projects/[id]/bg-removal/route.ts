import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { z } from "zod";
import { loadStudioProject } from "@/lib/studio-access";
import { PROVIDERS, bgConfig, pickProvider, trustedOutput, type ProviderId } from "@/lib/bg-removal";
import { CREATOR_MAX_SEC } from "@/lib/studio-docs";

export const maxDuration = 120;
type SB = Extract<Awaited<ReturnType<typeof loadStudioProject>>, { sb: unknown }>["sb"];
const JOB_COLS = "id,asset_id,provider,status,external_id,duration_sec,cost_estimate_usd,result_path,error,created_at,updated_at";

async function sourceOf(sb: SB, id: string, assetId: string) {
  const { data: a } = await sb.from("assets").select("id,kind,storage_path,meta").eq("id", assetId).eq("project_id", id).maybeSingle();
  const durationSec = (a?.meta as { durationSec?: number } | null)?.durationSec;
  return a && a.kind === "video" && durationSec ? { ...a, durationSec } : null;
}

/** Met à jour une tâche en cours auprès du fournisseur ; une fois terminée, copie le résultat dans le stockage privé. */
async function refresh(sb: SB, userId: string, projectId: string, job: Record<string, any>) {
  if (job.status !== "queued" && job.status !== "running") return job;
  const p = PROVIDERS[job.provider as ProviderId];
  if (!p?.configured()) return job;
  let patch: Record<string, unknown>;
  try {
    const s = await p.status(job.external_id);
    if (s.state === "done") {
      if (!s.outputUrl || !trustedOutput(s.outputUrl)) throw new Error("adresse du résultat non reconnue");
      const r = await fetch(s.outputUrl, { signal: AbortSignal.timeout(90_000) });
      if (!r.ok) throw new Error(`téléchargement du résultat impossible (${r.status})`);
      const bytes = Buffer.from(await r.arrayBuffer());
      const path = `${userId}/${projectId}/detourage/${job.id}.${p.resultExt}`;
      const up = await sb.storage.from("media").upload(path, new Blob([bytes]), { contentType: p.resultExt === "mp4" ? "video/mp4" : "video/webm", upsert: true });
      if (up.error) throw new Error(`stockage : ${up.error.message}`);
      patch = { status: "done", result_path: path, error: null };
    } else patch = { status: s.state, ...(s.error ? { error: s.error } : {}) };
  } catch (e) {
    patch = { status: "failed", error: e instanceof Error ? e.message.slice(0, 300) : "échec" };
  }
  const { data } = await sb.from("media_jobs").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", job.id).select(JOB_COLS).single();
  return data ?? { ...job, ...patch };
}

/** État : fournisseurs configurés, estimation du coût pour la vidéo, dernière tâche (actualisée). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await loadStudioProject(id, ["creator"]);
  if ("error" in l) return l.error;
  const assetId = new URL(req.url).searchParams.get("assetId");
  const src = assetId && z.string().uuid().safeParse(assetId).success ? await sourceOf(l.sb, id, assetId) : null;
  const provider = pickProvider();
  let { data: job }: { data: Record<string, any> | null } = await l.sb.from("media_jobs").select(JOB_COLS).eq("project_id", id)
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (job) job = await refresh(l.sb, l.user.id, id, job);
  return NextResponse.json({
    providers: bgConfig(), provider: provider?.id ?? null,
    estimate: src ? Object.fromEntries(bgConfig().map((c) => [c.id, PROVIDERS[c.id].estimateUsd(src.durationSec)])) : null,
    durationSec: src?.durationSec ?? null, job,
  });
}

const Body = z.object({ assetId: z.string().uuid(), provider: z.enum(["replicate", "bria"]).optional() });

/** Lance la suppression de l'arrière-plan (tâche asynchrone : queued → running → done / failed). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await loadStudioProject(id, ["creator"]);
  if ("error" in l) return l.error;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const p = pickProvider(body.data.provider);
  if (!p) return NextResponse.json({ error: "Suppression d'arrière-plan non configurée : ajoutez REPLICATE_API_TOKEN (ou BRIA_API_KEY) dans les variables Render." }, { status: 503 });
  const src = await sourceOf(l.sb, id, body.data.assetId);
  if (!src) return NextResponse.json({ error: "Vidéo introuvable ou non mesurée." }, { status: 404 });
  if (src.durationSec > CREATOR_MAX_SEC + 0.5) return NextResponse.json({ error: `Vidéo trop longue (${Math.round(src.durationSec)} s) : ${CREATOR_MAX_SEC} s au maximum.` }, { status: 422 });
  const { data: busy } = await l.sb.from("media_jobs").select("id").eq("project_id", id).in("status", ["queued", "running"])
    .gt("created_at", new Date(Date.now() - 30 * 60_000).toISOString()).limit(1);
  if (busy?.length) return NextResponse.json({ error: "Une suppression d'arrière-plan est déjà en cours pour ce projet." }, { status: 409 });
  const { data: signed } = await l.sb.storage.from("media").createSignedUrl(src.storage_path, 7200);
  if (!signed?.signedUrl) return NextResponse.json({ error: "Lien de la vidéo indisponible." }, { status: 500 });
  const limit = await takeQuota(l.sb, "bg", id);
  if (limit) return limit;
  const { data: job, error } = await l.sb.from("media_jobs").insert({
    project_id: id, asset_id: src.id, kind: "bg_removal", provider: p.id, status: "queued",
    duration_sec: src.durationSec, cost_estimate_usd: p.estimateUsd(src.durationSec), source_path: src.storage_path,
  }).select(JOB_COLS).single();
  if (error || !job) return NextResponse.json({ error: `Enregistrement impossible : ${error?.message ?? "aucune ligne"}` }, { status: 500 });
  try {
    const { externalId } = await p.start(signed.signedUrl);
    const { data } = await l.sb.from("media_jobs").update({ external_id: externalId, status: "running", updated_at: new Date().toISOString() }).eq("id", job.id).select(JOB_COLS).single();
    return NextResponse.json({ job: data ?? job });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "échec du lancement";
    await l.sb.from("media_jobs").update({ status: "failed", error: msg.slice(0, 300) }).eq("id", job.id);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
