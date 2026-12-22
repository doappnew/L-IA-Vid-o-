import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { z } from "zod";
import { geminiConfigured } from "@/lib/gemini";
import { writeStoryboard } from "@/lib/scenarist";
import { StoryboardDoc, EditedScene, applyEdits, MAX_SCENES } from "@/lib/storyboard";
import { tooCloseToScreens, screensDominant } from "@/lib/background";
import { loadProject } from "@/lib/project-load";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

/** Génère un nouveau storyboard (nouvelle version) : scènes + fond choisi parmi les candidats. */
export async function POST(_req: Request, { params }: Ctx) {
  const { id } = await params;
  if (!geminiConfigured())
    return NextResponse.json({ error: "Gemini n'est pas configuré : ajoutez GEMINI_API_KEY côté serveur." }, { status: 503 });
  const l = await loadProject(id, true);
  if ("error" in l) return l.error;
  if (!l.screens.length)
    return NextResponse.json({ error: "Aucune capture analysée. Lancez d'abord l'analyse IA de vos captures." }, { status: 400 });

  const limit = await takeQuota(l.sb, "ai", id);
  if (limit) return limit;
  let content;
  try {
    content = await writeStoryboard(l.project, l.screens, l.candidates);
  } catch (e) {
    return NextResponse.json({ error: `Scénariste : ${e instanceof Error ? e.message : "erreur"}` }, { status: 502 });
  }
  for (const f of l.failures) content.warnings.push(`Palette non extraite pour ${f}`);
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
  background: z.unknown().optional(), // vérifié par sanitizeBackground (hex, contraste)
  validate: z.boolean().default(false),
});

/** Enregistre les modifications (scènes et fond), avec tous les contrôles serveur. */
export async function PUT(req: Request, { params }: Ctx) {
  const { id } = await params;
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: body.error.issues[0]?.message ?? "Données invalides." }, { status: 400 });
  const l = await loadProject(id, false);
  if ("error" in l) return l.error;

  const { data: sbRow } = await l.sb.from("storyboards").select("id,content")
    .eq("id", body.data.storyboardId).eq("project_id", id).maybeSingle();
  if (!sbRow) return NextResponse.json({ error: "Storyboard introuvable." }, { status: 404 });
  const prev = StoryboardDoc.safeParse(sbRow.content);
  if (!prev.success) return NextResponse.json({ error: "Storyboard enregistré illisible : régénérez-le." }, { status: 409 });

  let result;
  // La durée demandée suit le projet (elle peut avoir été modifiée depuis la génération).
  try { result = applyEdits({ ...prev.data, targetDurationSec: l.project.duration_sec }, body.data.scenes, l.screens, body.data.background); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Données invalides." }, { status: 400 }); }

  const notes = [...result.notes];
  if (tooCloseToScreens(result.doc.background.colors, screensDominant(l.screenPalettes)))
    notes.push("Fond très proche de la couleur des écrans : le contour du téléphone les séparera, mais un fond plus contrasté serait plus lisible.");

  const { error } = await l.sb.from("storyboards")
    .update({ content: result.doc, validated: body.data.validate }).eq("id", sbRow.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, validated: body.data.validate, notes, background: result.doc.background });
}
