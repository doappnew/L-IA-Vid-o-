import { z } from "zod";
import type { Synthesize } from "./tts";
import { buildCues } from "./subtitles";

// Voix prédéfinies de Gemini TTS (sélection).
export const VOICES = [
  { id: "Kore", label: "Kore — ferme" },
  { id: "Puck", label: "Puck — enjouée" },
  { id: "Charon", label: "Charon — informative" },
  { id: "Aoede", label: "Aoede — légère" },
  { id: "Zephyr", label: "Zephyr — lumineuse" },
  { id: "Leda", label: "Leda — jeune" },
  { id: "Orus", label: "Orus — posée" },
  { id: "Sulafat", label: "Sulafat — chaleureuse" },
] as const;
export const TONES = {
  calme: "calm and reassuring", chaleureux: "warm and friendly", dynamique: "energetic and upbeat",
  professionnel: "professional and confident", pedagogique: "clear and patient, like a teacher",
} as const;
export const SPEEDS = { "0.85": "Lente", "1": "Normale", "1.15": "Rapide" } as const;

export const VoiceSettings = z.object({
  voice: z.enum(VOICES.map((v) => v.id) as [string, ...string[]]),
  tone: z.enum(Object.keys(TONES) as [keyof typeof TONES, ...(keyof typeof TONES)[]]),
  speed: z.union([z.literal(0.85), z.literal(1), z.literal(1.15)]),
});
export type VoiceSettingsT = z.infer<typeof VoiceSettings>;
export const DEFAULT_VOICE: VoiceSettingsT = { voice: "Sulafat", tone: "chaleureux", speed: 1 };

export const Cue = z.object({ start: z.number().min(0), end: z.number().min(0), text: z.string() });
export const SceneAudio = z.object({
  assetId: z.string().uuid(),
  storagePath: z.string(),
  durationSec: z.number().positive(), // mesurée sur le fichier produit
  text: z.string(), // texte réellement lu (pour savoir si la narration a changé depuis)
  voice: z.string(), tone: z.string(), speed: z.number(),
  model: z.string(),
  tempo: z.number().optional(), // accélération appliquée (1 = aucune)
  wordsPerSec: z.number().optional(), // débit final mesuré
  verified: z.boolean().optional(), // transcription relue et conforme au texte
  defect: z.string().optional(), // voix défectueuse à régénérer (ex. consigne lue)
  subtitles: z.array(Cue),
  generatedAt: z.string(),
});
export type SceneAudioT = z.infer<typeof SceneAudio>;

/** Alertes de durée : la voix ne doit pas déborder de sa scène ni de la durée demandée. On ne coupe jamais l'audio. */
export function durationIssues(scenes: { durationSec: number; narration: string; audio?: SceneAudioT | null }[], target: number) {
  const perScene = scenes.map((s, i) =>
    s.audio && s.audio.durationSec > s.durationSec + 0.05
      ? `Scène ${i + 1} : la voix dure ${s.audio.durationSec.toFixed(1)} s pour une scène de ${s.durationSec} s. Allongez la scène ou raccourcissez le texte.`
      : null);
  const needed = scenes.reduce((t, s) => t + Math.max(s.durationSec, s.audio?.durationSec ?? 0), 0);
  const total = needed > target + 0.05
    ? `Avec la voix, la vidéo durerait ${needed.toFixed(1)} s pour ${target} s demandées. Raccourcissez des textes.` : null;
  return { perScene, total };
}

export type Tighten = (wav: Uint8Array, text: string) => Promise<{ wav: Uint8Array; durationSec: number; tempo: number; wordsPerSec: number }>;

export type Verify = (wav: Uint8Array, text: string) => Promise<{ ok: boolean; extra: string[]; heardWords: number }>;
export const MAX_VOICE_TRIES = 3; // 1 essai + 2 régénérations

export type VoiceStore = {
  save(path: string, wav: Uint8Array): Promise<void>;
  insertAsset(row: { storage_path: string; filename: string; size_bytes: number }): Promise<string>; // renvoie l'id
  removeOld(audio: SceneAudioT): Promise<void>;
};

/** Génère la voix de chaque scène demandée. Chaque scène réussie est enregistrée ; les échecs sont listés. */
export async function generateVoices(input: {
  scenes: { id: string; narration: string; audio?: SceneAudioT | null }[];
  only?: string; // id d'une scène à régénérer seule
  force?: boolean; // régénérer aussi les scènes qui ont déjà un audio
  pauseMs?: number; // pause entre deux demandes (quota Gemini), 5 s par défaut
  settings: VoiceSettingsT; language: string; userId: string; projectId: string; model: string;
  synth: Synthesize; store: VoiceStore; uuid?: () => string;
  tighten?: Tighten; // post-traitement (silences, accélération) ; absent = audio brut
  verify?: Verify; // relecture par transcription ; absent = pas de vérification
}): Promise<{ audio: Map<string, SceneAudioT>; errors: string[] }> {
  const uuid = input.uuid ?? (() => crypto.randomUUID());
  const audio = new Map<string, SceneAudioT>(); const errors: string[] = [];
  const pause = input.pauseMs ?? 5000;
  let calls = 0;
  for (const [i, s] of input.scenes.entries()) {
    if (input.only && s.id !== input.only) continue;
    const text = s.narration.trim();
    if (!input.only && !input.force && s.audio && s.audio.text === text && !s.audio.defect) continue; // texte inchangé : voix conservée
    if (!text) { if (input.only) errors.push(`Scène ${i + 1} : aucun texte de voix off.`); continue; }
    try {
      let r: Awaited<ReturnType<Tighten>> | null = null, spoken = 0, last = "";
      for (let level = 0; level < MAX_VOICE_TRIES && !r; level++) {
        if (calls++ > 0 && pause > 0) await new Promise((res) => setTimeout(res, pause)); // une demande à la fois
        let raw;
        try {
          raw = await input.synth(text, input.settings.voice, input.settings.speed, { tone: TONES[input.settings.tone as keyof typeof TONES], language: input.language, styleLevel: level });
        } catch (e) {
          if ((e instanceof Error && e.message.startsWith("Limite de Gemini")) || level === MAX_VOICE_TRIES - 1) throw e;
          last = e instanceof Error ? e.message : "échec"; continue; // style refusé : essai suivant, plus simple
        }
        const t = input.tighten ? await input.tighten(raw.wav, text) : { ...raw, tempo: 1, wordsPerSec: Math.round((text.split(/\s+/).length / raw.durationSec) * 100) / 100 };
        if (!input.verify) { r = t; break; }
        if (pause > 0) await new Promise((res) => setTimeout(res, pause));
        const v = await input.verify(t.wav, text);
        if (v.ok) { r = t; spoken = v.heardWords; }
        else last = `mots en trop entendus : « ${v.extra.slice(0, 8).join(" ")}${v.extra.length > 8 ? "…" : ""} »`;
      }
      if (!r) throw new Error(`voix non conforme après ${MAX_VOICE_TRIES} essais (${last}). Voix non enregistrée.`);
      if (spoken) r = { ...r, wordsPerSec: Math.round((spoken / r.durationSec) * 100) / 100 }; // débit réel entendu
      const path = `${input.userId}/${input.projectId}/voix-${s.id}-${uuid()}.wav`;
      await input.store.save(path, r.wav);
      const assetId = await input.store.insertAsset({ storage_path: path, filename: `voix-scene-${i + 1}.wav`, size_bytes: r.wav.length });
      if (s.audio) await input.store.removeOld(s.audio).catch(() => {});
      audio.set(s.id, {
        assetId, storagePath: path, durationSec: Math.round(r.durationSec * 100) / 100, text,
        voice: input.settings.voice, tone: input.settings.tone, speed: input.settings.speed, model: input.model,
        tempo: r.tempo, wordsPerSec: r.wordsPerSec, verified: Boolean(input.verify),
        subtitles: buildCues(text, r.durationSec), generatedAt: new Date().toISOString(),
      });
    } catch (e) {
      errors.push(`Scène ${i + 1} : ${e instanceof Error ? e.message : "échec"}`);
    }
  }
  return { audio, errors };
}
