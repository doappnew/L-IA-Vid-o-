import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { z } from "zod";
import { geminiConfigured } from "@/lib/gemini";
import { shortenNarrations } from "@/lib/scenarist";
import { loadProject } from "@/lib/project-load";

export const maxDuration = 300;
const Body = z.object({ scenes: z.array(z.object({
  id: z.string().max(40), narration: z.string().max(600), durationSec: z.number().positive(), assetId: z.string().uuid(),
})).max(30) });

/** « Raccourcir les textes » : renvoie des propositions avant/après ; rien n'est enregistré. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!geminiConfigured()) return NextResponse.json({ error: "Gemini n'est pas configuré : ajoutez GEMINI_API_KEY côté serveur." }, { status: 503 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Données invalides." }, { status: 400 });
  const l = await loadProject(id, false);
  if ("error" in l) return l.error;
  const limit = await takeQuota(l.sb, "ai", id);
  if (limit) return limit;
  try {
    return NextResponse.json({ proposals: await shortenNarrations(body.data.scenes, l.screens, l.project.language) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Échec." }, { status: 502 });
  }
}
