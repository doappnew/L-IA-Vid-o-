import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { z } from "zod";
import { loadStudioProject, latestDoc, saveDoc } from "@/lib/studio-access";
import { synthesize, ttsConfigured, ttsModel } from "@/lib/tts";
import { VoiceSettings, generateVoices } from "@/lib/voice";
import { tightenVoice } from "@/lib/audio-fx";
import { verifyVoice } from "@/lib/transcribe";
import { AppAdDoc, ProductAdDoc } from "@/lib/studio-docs";

export const maxDuration = 300;
const Body = z.object({ sceneId: z.string().max(40).optional(), force: z.boolean().default(false), settings: VoiceSettings });

/** Voix off (même moteur que le studio Démo) pour les scènes de la publicité enregistrée. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const l = await loadStudioProject(id, ["app_ad", "product_ad"]);
  if ("error" in l) return l.error;
  if (!ttsConfigured()) return NextResponse.json({ error: "Voix off non configurée : GEMINI_API_KEY absente côté serveur." }, { status: 503 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Réglages de voix invalides." }, { status: 400 });
  const row = await latestDoc(l.sb, id);
  const parsed = (l.project.studio === "app_ad" ? AppAdDoc : ProductAdDoc).safeParse(row?.content);
  if (!row || !parsed.success) return NextResponse.json({ error: "Enregistrez d'abord vos scènes." }, { status: 409 });
  const doc = parsed.data;
  const limit = await takeQuota(l.sb, "ai", id);
  if (limit) return limit;
  const { audio, errors } = await generateVoices({
    scenes: doc.scenes, only: body.data.sceneId, force: body.data.force, settings: body.data.settings, language: l.project.language ?? "fr",
    userId: l.user.id, projectId: id, model: ttsModel(), synth: synthesize, tighten: tightenVoice, verify: verifyVoice,
    store: {
      async save(path, wav) {
        const { error } = await l.sb.storage.from("media").upload(path, new Blob([Buffer.from(wav)], { type: "audio/wav" }), { contentType: "audio/wav", upsert: false });
        if (error) throw new Error(`stockage : ${error.message}`);
      },
      async insertAsset(r) {
        const { data, error } = await l.sb.from("assets").insert({ project_id: id, kind: "audio", mime_type: "audio/wav", position: 1000, meta: { voice: true }, ...r }).select("id").single();
        if (error || !data) { await l.sb.storage.from("media").remove([r.storage_path]); throw new Error(`enregistrement : ${error?.message ?? "aucune ligne"}`); }
        return data.id;
      },
      async removeOld(old) { await l.sb.storage.from("media").remove([old.storagePath]); await l.sb.from("assets").delete().eq("id", old.assetId); },
    },
  });
  if (!audio.size) return errors.length ? NextResponse.json({ error: errors.join("\n") }, { status: 502 }) : NextResponse.json({ generated: 0, note: "Toutes les scènes ont déjà une voix à jour." });
  const next = { ...doc, voice: body.data.settings, scenes: doc.scenes.map((s) => (audio.has(s.id) ? { ...s, audio: audio.get(s.id) } : s)) };
  const r = await saveDoc(l.sb, l.project, next, row.validated); // reste validé si c'était le cas et toujours correct
  return NextResponse.json({ generated: audio.size, errors, save: r }, { status: r.ok ? 200 : r.status });
}
