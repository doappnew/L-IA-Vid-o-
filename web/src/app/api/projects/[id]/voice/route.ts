import { NextResponse } from "next/server";
import { takeQuota } from "@/lib/account";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { StoryboardDoc } from "@/lib/storyboard";
import { synthesize, ttsConfigured, ttsModel } from "@/lib/tts";
import { VoiceSettings, generateVoices, durationIssues } from "@/lib/voice";
import { tightenVoice } from "@/lib/audio-fx";
import { verifyVoice } from "@/lib/transcribe";

export const maxDuration = 300;
const Body = z.object({ storyboardId: z.string().uuid(), sceneId: z.string().max(40).optional(), force: z.boolean().default(false), settings: VoiceSettings });

/** Génère la voix off de toutes les scènes (ou d'une seule) du storyboard validé. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ttsConfigured())
    return NextResponse.json({ error: "Voix off non configurée : GEMINI_API_KEY absente côté serveur." }, { status: 503 });
  const body = Body.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Réglages de voix invalides." }, { status: 400 });

  const sb = await supabaseServer();
  const { data: auth } = await sb.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Non connecté." }, { status: 401 });
  const { data: project } = await sb.from("projects").select("id,language,duration_sec").eq("id", id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Projet introuvable." }, { status: 404 });
  const { data: row } = await sb.from("storyboards").select("id,content,validated")
    .eq("id", body.data.storyboardId).eq("project_id", id).maybeSingle();
  if (!row) return NextResponse.json({ error: "Storyboard introuvable." }, { status: 404 });
  if (!row.validated) return NextResponse.json({ error: "Validez d'abord le storyboard (bouton « Valider le storyboard »)." }, { status: 409 });
  const doc = StoryboardDoc.safeParse(row.content);
  if (!doc.success) return NextResponse.json({ error: "Storyboard illisible : régénérez-le." }, { status: 409 });

  const limit = await takeQuota(sb, "ai", id);
  if (limit) return limit;
  const { audio, errors } = await generateVoices({
    scenes: doc.data.scenes, only: body.data.sceneId, force: body.data.force, settings: body.data.settings, language: project.language,
    userId: auth.user.id, projectId: id, model: ttsModel(), synth: synthesize, tighten: tightenVoice, verify: verifyVoice,
    store: {
      async save(path, wav) {
        const { error } = await sb.storage.from("media").upload(path, new Blob([Buffer.from(wav)], { type: "audio/wav" }), { contentType: "audio/wav", upsert: false });
        if (error) throw new Error(`stockage : ${error.message}`);
      },
      async insertAsset(r) {
        const { data, error } = await sb.from("assets").insert({ project_id: id, kind: "audio", mime_type: "audio/wav", position: 1000, ...r }).select("id").single();
        if (error || !data) { await sb.storage.from("media").remove([r.storage_path]); throw new Error(`enregistrement : ${error?.message ?? "aucune ligne"}`); }
        return data.id;
      },
      async removeOld(old) {
        await sb.storage.from("media").remove([old.storagePath]);
        await sb.from("assets").delete().eq("id", old.assetId);
      },
    },
  });

  // Seules les scènes réussies changent ; le storyboard reste validé.
  const content = StoryboardDoc.parse({
    ...doc.data, voice: body.data.settings,
    scenes: doc.data.scenes.map((s) => (audio.has(s.id) ? { ...s, audio: audio.get(s.id) } : s)),
  });
  if (audio.size) {
    const { error } = await sb.from("storyboards").update({ content }).eq("id", row.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const paths = [...audio.values()].map((a) => a.storagePath);
  const signed = paths.length ? (await sb.storage.from("media").createSignedUrls(paths, 3600)).data ?? [] : [];
  const urls = Object.fromEntries([...audio.keys()].map((k, i) => [k, signed[i]?.signedUrl ?? null]));
  const issues = durationIssues(content.scenes, project.duration_sec);
  if (!audio.size && !errors.length) return NextResponse.json({ generated: 0, errors, audio: {}, urls: {}, issues, note: "Toutes les scènes ont déjà une voix." });
  if (!audio.size) return NextResponse.json({ error: errors.join("\n"), errors }, { status: 502 });
  return NextResponse.json({ generated: audio.size, errors, audio: Object.fromEntries(audio), urls, issues });
}
