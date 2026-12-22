import { NextResponse } from "next/server";
import { supabaseServer } from "./supabase/server";
import { isAdminUser } from "./admin";
import { getAccount } from "./account";
import { isStudioDoc, type StudioDocId } from "./studio-docs";

/**
 * Accès à un projet de studio depuis une route API : connecté, propriétaire (RLS),
 * et studio ouvert à cette personne (les limites de la formule sont comptées par takeQuota et start_render).
 */
export async function loadStudioProject(id: string, only?: StudioDocId[]) {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return { error: NextResponse.json({ error: "Non connecté." }, { status: 401 }) } as const;
  const { data: project } = await sb.from("projects").select("id,name,description,objective,prompt,language,studio,format,user_id").eq("id", id).maybeSingle();
  if (!project) return { error: NextResponse.json({ error: "Projet introuvable." }, { status: 404 }) } as const;
  const studio = project.studio as string;
  if (!openTo(studioOf(studio), isAdminUser(auth.user), (await getAccount())?.openStudios ?? []))
    return { error: NextResponse.json({ error: "Ce studio sera bientôt disponible." }, { status: 403 }) } as const;
  if (!isStudioDoc(studio) || (only && !only.includes(studio)))
    return { error: NextResponse.json({ error: "Action non disponible pour ce studio." }, { status: 400 }) } as const;
  return { sb, user: auth.user, project: { ...project, studio: studio as StudioDocId } } as const;
}

/** Dernier document enregistré du projet. */
export async function latestDoc(sb: Awaited<ReturnType<typeof supabaseServer>>, id: string) {
  const { data } = await sb.from("storyboards").select("id,version,validated,content").eq("project_id", id)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  return data;
}

import { checkDoc, DOCS, projectDuration, type AssetInfo, type StudioDoc } from "./studio-docs";
import { openTo, studioOf } from "./studios";
type SB = Awaited<ReturnType<typeof supabaseServer>>;

/** Médias du projet avec leurs mesures serveur (assets.meta) et analyses. */
export async function loadAssets(sb: SB, id: string): Promise<AssetInfo[]> {
  const { data } = await sb.from("assets").select("id,kind,storage_path,filename,meta,analysis,position").eq("project_id", id).order("position");
  return (data ?? []) as AssetInfo[];
}

/** Masque (ou vidéo transparente) terminé pour la vidéo source, s'il existe. */
export async function maskPathFor(sb: SB, projectId: string, assetId: string | null | undefined) {
  if (!assetId) return null;
  const { data } = await sb.from("media_jobs").select("result_path").eq("project_id", projectId).eq("asset_id", assetId)
    .eq("status", "done").not("result_path", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data?.result_path ?? null;
}

/** Parse le document (zod), vérifie les médias, construit le plan, puis enregistre. Validé seulement sans erreur. */
export async function saveDoc(sb: SB, project: { id: string; studio: keyof typeof DOCS }, input: unknown, validate: boolean) {
  const parsed = DOCS[project.studio].safeParse(input);
  if (!parsed.success) {
    const errors = parsed.error.issues.slice(0, 8).map((i) => (i.path.length ? `${i.path.join(" › ")} : ` : "") + i.message);
    return { ok: false as const, status: 400, errors, warnings: [] as string[] };
  }
  const doc = parsed.data as StudioDoc;
  if (!studioOf(project.studio).formats.includes(doc.format)) return { ok: false as const, status: 400, errors: ["Format non disponible pour ce studio."], warnings: [] };
  const assets = await loadAssets(sb, project.id);
  const maskPath = doc.studio === "creator" ? await maskPathFor(sb, project.id, doc.sourceAssetId) : null;
  const res = checkDoc(doc, assets, { maskPath });
  const validated = validate && !res.errors.length;
  const content = { ...doc, plan: validated ? res.plan : null };
  const last = await latestDoc(sb, project.id);
  const q = last
    ? sb.from("storyboards").update({ content, validated }).eq("id", last.id).select("id,version").single()
    : sb.from("storyboards").insert({ project_id: project.id, version: 1, content, validated }).select("id,version").single();
  const { data: row, error } = await q;
  if (error || !row) return { ok: false as const, status: 500, errors: [`Enregistrement impossible : ${error?.message ?? "aucune ligne"}`], warnings: res.warnings };
  await sb.from("projects").update({ format: doc.format, duration_sec: projectDuration(res.totalSec), updated_at: new Date().toISOString(),
    ...(validated ? { status: "storyboard_ready" } : {}) }).eq("id", project.id);
  return { ok: true as const, status: validate && res.errors.length ? 422 : 200, id: row.id, validated, errors: res.errors, warnings: res.warnings, totalSec: res.totalSec, doc };
}
