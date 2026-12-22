import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { z } from "zod";
import { loadStudioProject } from "@/lib/studio-access";
import { geminiConfigured, QuotaError } from "@/lib/gemini";
import { extractWav } from "@/lib/media-probe";
import { transcribeTimed } from "@/lib/transcribe";
import { CREATOR_MAX_SEC } from "@/lib/studio-docs";

export const maxDuration = 300;
const Body = z.object({ assetId: z.string().uuid() });

/** Sous-titres automatiques : transcription horodatée de la voix d'origine de la vidéo (proposition, non enregistrée). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await loadStudioProject(id, ["creator"]);
  if ("error" in l) return l.error;
  if (!geminiConfigured()) return NextResponse.json({ error: "Transcription non configurée : GEMINI_API_KEY absente côté serveur." }, { status: 503 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const { data: a } = await l.sb.from("assets").select("storage_path,kind,meta").eq("id", body.data.assetId).eq("project_id", id).maybeSingle();
  const dur = (a?.meta as { durationSec?: number } | null)?.durationSec;
  if (!a || a.kind !== "video" || !dur) return NextResponse.json({ error: "Vidéo introuvable ou non mesurée." }, { status: 404 });
  const { data: s } = await l.sb.storage.from("media").createSignedUrl(a.storage_path, 900);
  if (!s?.signedUrl) return NextResponse.json({ error: "Lien de la vidéo indisponible." }, { status: 500 });
  const limit = await takeQuota(l.sb, "ai", id);
  if (limit) return limit;
  try {
    const wav = await extractWav(s.signedUrl, CREATOR_MAX_SEC + 1);
    const cues = await transcribeTimed(wav, dur);
    return NextResponse.json({ subtitles: cues });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Échec de la transcription." }, { status: e instanceof QuotaError ? 429 : 502 });
  }
}
