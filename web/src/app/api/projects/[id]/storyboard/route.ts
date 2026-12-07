import { NextResponse } from "next/server";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { geminiConfigured } from "@/lib/gemini";
import { ScreenAnalysis } from "@/lib/analysis";
import { writeStoryboard } from "@/lib/scenarist";
import { StoryboardDoc, EditedScene, applyEdits, MAX_SCENES, type Screen } from "@/lib/storyboard";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

// Charge le projet et ses captures analysées. La sécurité par ligne (RLS)
// garantit qu'un utilisateur ne voit que ses propres données.
async function load(id: string) {
  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return { error: NextResponse.json({ error: "Non connecté." }, { status: 401 }) } as const;
  const { data: project } = await sb.from("projects")
    .select("id,name,description,objective,prompt,duration_sec,language,style").eq("id", id).maybeSingle();
  if (!project) return { error: NextResponse.json({ error: "Projet introuvable." }, { status: 404 }) } as const;
  const { data: assets } = await sb.from("assets")
    .select("id,filename,storage_path,analysis").eq("project_id", id).eq("kind", "image").order("position");
  const screens: Screen[] = [];
  for (const a of assets ?? []) {
    const parsed = ScreenAnalysis.safeParse(a.analysis);
    if (parsed.success) screens.push({ assetId: a.id, storagePath: a.storage_path, filename: a.filename, analysis: parsed.data });
  }
  return { sb, project, screens } as const;
}

/** Génère un nouveau storyboard (nouvelle version) avec l'agent Scénariste. */
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  const l = await load(id);
  if ("error" in l) return l.error;
  if (!geminiConfigured())
    return NextResponse.json({ error: "Gemini n'est pas configuré : ajoutez GEMINI_API_KEY côté serveur." }, { status: 503 });
  if (!l.screens.length)
    return NextResponse.json({ error: "Aucune capture analysée. Lancez d'abord l'analyse IA de vos captures." }, { status: 400 });

  let content;
  try {
    content = await writeStoryboard(l.project, l.screens);
  } catch (e) {
    return NextResponse.json({ error: `Scénariste : ${e instanceof Error ? e.message : "erreur"}` }, { status: 502 });
  }
  const { data: last } = await l.sb.from("storyboards").select("version").eq("project_id", id)
    .order("version", { ascending: false }).limit(1).maybeSingle();
  const { data: row, error } = await l.sb.from("storyboards")
    .insert({ project_id: id, version: (last?.version ?? 0) + 1, content, validated: false }).select("id,version").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await l.sb.from("projects").update({ status: "storyboard_ready", updated_at: new Date().toISOString() }).eq("id", id);
  return NextResponse.json({ id: row.id, version: row.version, scenes: content.scenes.length, warnings: content.warnings.length });
}

const Body = z.object({
  storyboardId: z.string().uuid(),
  scenes: z.array(EditedScene).min(1, "Gardez au moins une scène.").max(MAX_SCENES),
  validate: z.boolean().default(false),
});

/** Enregistre les modifications de l'utilisateur (et, en option, valide le storyboard). */
export async function PUT(req: Request, { params }: Ctx) {
  const { id } = await params;
  const l = await load(id);
  if ("error" in l) return l.error;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: body.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });

  const { data: sbRow } = await l.sb.from("storyboards").select("id,content")
    .eq("id", body.data.storyboardId).eq("project_id", id).maybeSingle();
  if (!sbRow) return NextResponse.json({ error: "Storyboard introuvable." }, { status: 404 });
  const prev = StoryboardDoc.safeParse(sbRow.content);
  if (!prev.success) return NextResponse.json({ error: "Storyboard enregistré illisible : régénérez-le." }, { status: 409 });

  let content;
  try { content = applyEdits(prev.data, body.data.scenes, l.screens); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Données invalides." }, { status: 400 }); }

  const { error } = await l.sb.from("storyboards")
    .update({ content, validated: body.data.validate }).eq("id", sbRow.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, validated: body.data.validate });
}
