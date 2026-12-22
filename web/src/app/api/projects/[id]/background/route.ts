import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { z } from "zod";
import { geminiConfigured } from "@/lib/gemini";
import { chooseBackground } from "@/lib/scenarist";
import { StoryboardDoc } from "@/lib/storyboard";
import { sameBackground } from "@/lib/background";
import { loadProject } from "@/lib/project-load";

export const maxDuration = 120;
const Body = z.object({ storyboardId: z.string().uuid() });

/** « Regénérer le fond » : le Directeur artistique choisit un autre candidat ; enregistré aussitôt. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!geminiConfigured())
    return NextResponse.json({ error: "Gemini n'est pas configuré : ajoutez GEMINI_API_KEY côté serveur." }, { status: 503 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  const l = await loadProject(id, true);
  if ("error" in l) return l.error;
  const limit = await takeQuota(l.sb, "ai", id);
  if (limit) return limit;

  const { data: row } = await l.sb.from("storyboards").select("id,content")
    .eq("id", body.data.storyboardId).eq("project_id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Storyboard introuvable." }, { status: 404 });
  const doc = StoryboardDoc.safeParse(row.content);
  if (!doc.success) return NextResponse.json({ error: "Storyboard enregistré illisible : régénérez-le." }, { status: 409 });

  const others = l.candidates.filter((c) => !sameBackground(c, doc.data.background));
  let result;
  try { result = await chooseBackground(l.project, l.screens, others); }
  catch (e) { return NextResponse.json({ error: `Directeur artistique : ${e instanceof Error ? e.message : "erreur"}` }, { status: 502 }); }

  const content = StoryboardDoc.parse({ ...doc.data, background: result.background });
  const { error } = await l.sb.from("storyboards").update({ content, validated: false }).eq("id", row.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ background: result.background, notes: [...result.warnings, ...l.failures.map((f) => `Palette non extraite pour ${f}`)], candidates: l.candidates });
}
