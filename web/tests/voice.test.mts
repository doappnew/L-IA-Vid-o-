import http from "node:http";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { synthesize, wavInfo, pcmToWav } from "../src/lib/tts";
import { NotConfiguredError } from "../src/lib/gemini";
import { buildCues, splitText } from "../src/lib/subtitles";
import { generateVoices, durationIssues, DEFAULT_VOICE, type SceneAudioT } from "../src/lib/voice";
import { StoryboardDoc } from "../src/lib/storyboard";

const ok = (n: string, c: boolean, extra = "") => { console.log(c ? "OK   " : "ÉCHEC", n, extra); if (!c) process.exitCode = 1; };

// Faux serveur Gemini TTS : renvoie du PCM 16 bits mono à 24 kHz de la durée demandée.
let mode = "ok"; let seconds = 2.5; let seen: any = null;
const srv = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    seen = { url: req.url, key: req.headers["x-goog-api-key"], body: JSON.parse(body) };
    if (mode === "http500") { res.statusCode = 500; return res.end("boom"); }
    res.setHeader("content-type", "application/json");
    if (mode === "noaudio") return res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: "désolé" }] } }] }));
    const pcm = Buffer.alloc(Math.round(24000 * seconds) * 2);
    for (let i = 0; i < pcm.length / 2; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), i * 2);
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: pcm.toString("base64") } }] } }] }));
  });
}).listen(0);
await new Promise((r) => srv.once("listening", r));
process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(srv.address() as any).port}`;
const TEXT = "Welcome to Learning Local. Sign in with Pi, then pick your domain and start your first course today.";

// 1. Configuration
delete process.env.GEMINI_API_KEY;
try { await synthesize(TEXT, "Kore", 1); ok("sans clé : erreur de configuration", false); } catch (e) { ok("sans clé : NotConfiguredError (aucun faux succès)", e instanceof NotConfiguredError); }
process.env.GEMINI_API_KEY = "cle-test";
delete process.env.GEMINI_TTS_MODEL;

// 2. Requête et audio
const r = await synthesize(TEXT, "Kore", 1.15, { tone: "calm and reassuring" });
ok("modèle par défaut gemini-3.8-flash-tts", seen.url.includes("/models/gemini-3.8-flash-tts:generateContent"));
process.env.GEMINI_TTS_MODEL = "autre-modele-tts";
await synthesize(TEXT, "Kore", 1);
ok("modèle configurable (GEMINI_TTS_MODEL)", seen.url.includes("/models/autre-modele-tts:"));
delete process.env.GEMINI_TTS_MODEL;
ok("clé en en-tête, jamais dans l'URL", seen.key === "cle-test" && !seen.url.includes("cle-test"));
ok("sortie audio demandée", seen.body.generationConfig.responseModalities[0] === "AUDIO");
ok("voix transmise", seen.body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName === "Kore");
ok("texte envoyé = uniquement ce qui doit être dit", seen.body.contents[0].parts[0].text === TEXT);
ok("style passé par speechMetadata.style", typeof seen.body.contents[0].parts[0].speechMetadata?.style === "string" && !/read|aloud|exactly/i.test(seen.body.contents[0].parts[0].speechMetadata.style));
await synthesize(TEXT, "Kore", 1, { styleLevel: 2 });
ok("dernier essai : texte seul, sans style", seen.body.contents[0].parts[0].text === TEXT && !seen.body.contents[0].parts[0].speechMetadata);
ok("WAV valide, durée mesurée 2,5 s", Math.abs(r.durationSec - 2.5) < 0.001 && r.sampleRate === 24000);
fs.mkdirSync("../out", { recursive: true }); fs.writeFileSync("../out/voix-test.wav", r.wav);
const probe = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", "../out/voix-test.wav"]).toString());
ok("durée confirmée par ffprobe", Math.abs(probe - 2.5) < 0.01, `(${probe} s)`);
mode = "http500";
try { await synthesize(TEXT, "Kore", 1); ok("erreur HTTP remontée", false); } catch (e) { ok("erreur HTTP remontée", String(e).includes("500")); }
mode = "noaudio";
try { await synthesize(TEXT, "Kore", 1); ok("réponse sans audio refusée", false); } catch (e) { ok("réponse sans audio refusée", String(e).includes("aucun audio")); }
mode = "ok";
ok("WAV invalide refusé", (() => { try { wavInfo(new Uint8Array(20)); return false; } catch { return true; } })());
ok("PCM 48 kHz : durée correcte", Math.abs(wavInfo(pcmToWav(new Uint8Array(48000 * 2), 48000)).durationSec - 1) < 1e-9);

// 3. Sous-titres
const cues = buildCues(TEXT, 6);
ok("sous-titres : texte identique, rien d'inventé", cues.map((c) => c.text).join(" ") === TEXT.split(/\s+/).join(" "));
ok("sous-titres : alignés sur la durée réelle", cues[0].start === 0 && cues[cues.length - 1].end === 6 && cues.every((c, i) => i === 0 || c.start === cues[i - 1].end));
ok("sous-titres : morceaux courts (≤ 84 caractères)", splitText("mot ".repeat(80)).every((p) => p.length <= 84));
ok("sous-titres : texte vide → aucun", buildCues("  ", 3).length === 0);

// 4. Chaîne complète (stockage simulé)
const saved: string[] = [], rows: any[] = [], removed: string[] = [];
let n = 0;
const store = {
  async save(path: string) { saved.push(path); },
  async insertAsset(row: any) { rows.push(row); return `00000000-0000-4000-8000-00000000000${++n}`; },
  async removeOld(a: SceneAudioT) { removed.push(a.storagePath); },
};
seconds = 3.2;
const scenes = [{ id: "s1", narration: TEXT }, { id: "s2", narration: "" }, { id: "s3", narration: "Track your progress." }];
const out = await generateVoices({ scenes, settings: DEFAULT_VOICE, language: "en", userId: "u1", projectId: "p1", model: "m", synth: synthesize, pauseMs: 0, store, uuid: () => "x" });
ok("une voix par scène avec texte", out.audio.size === 2 && !out.audio.has("s2") && out.errors.length === 0);
ok("stocké dans dossier utilisateur/projet", saved[0] === "u1/p1/voix-s1-x.wav");
ok("ligne assets créée", rows.length === 2 && rows[0].filename === "voix-scene-1.wav" && rows[0].size_bytes > 1000);
ok("durée réelle enregistrée", out.audio.get("s1")!.durationSec === 3.2);
const one = await generateVoices({ scenes: scenes.map((s) => ({ ...s, audio: out.audio.get(s.id) ?? null })), only: "s3",
  settings: { voice: "Puck", tone: "dynamique", speed: 1.15 }, language: "en", userId: "u1", projectId: "p1", model: "m", synth: synthesize, pauseMs: 0, store, uuid: () => "y" });
ok("régénération d'une seule scène", one.audio.size === 1 && one.audio.get("s3")!.voice === "Puck" && removed.length === 1);
mode = "http500";
const failed = await generateVoices({ scenes, settings: DEFAULT_VOICE, language: "en", userId: "u1", projectId: "p1", model: "m", synth: synthesize, pauseMs: 0, store });
ok("échec : aucune voix, erreurs listées", failed.audio.size === 0 && failed.errors.length === 2);
mode = "ok";

// 5. Durée : signalée, jamais coupée
const a = (d: number) => ({ ...out.audio.get("s1")!, durationSec: d });
const iss = durationIssues([{ durationSec: 4, narration: TEXT, audio: a(7.4) }, { durationSec: 5, narration: "x", audio: a(3) }], 10);
ok("voix plus longue que la scène signalée", !!iss.perScene[0]?.includes("7.4") && iss.perScene[1] === null);
ok("dépassement de la durée totale signalé", !!iss.total?.includes("12.4"));
ok("audio non coupé (durée gardée)", a(7.4).durationSec === 7.4);

// 6. Anciens storyboards toujours lisibles
const old = StoryboardDoc.safeParse({ projectName: "P", language: "en", style: "tech-moderne", targetDurationSec: 90, warnings: [],
  source: { agent: "scenariste", model: "m", generatedAt: "" },
  scenes: [{ id: "s1", assetId: "11111111-1111-4111-8111-111111111111", durationSec: 5, title: "T", caption: "", narration: "", animation: "none", transition: "fade", highlight: null, features: [] }] });
ok("ancien storyboard : sans voix, réglages par défaut", old.success && old.data.scenes[0].audio === null && old.data.voice.voice === DEFAULT_VOICE.voice);
srv.close();

// 6. Garde-fou : transcription comparée au texte, régénération (2 fois max), puis échec clair
{
  const { compareTranscript } = await import("../src/lib/transcribe");
  const T = "Pick your domain and start your first course today.";
  ok("transcription conforme acceptée", compareTranscript(T, "Pick your domain, and start your first course today!").ok);
  const bad = compareTranscript(T, "Read the following text aloud, exactly as written. Do not add anything. " + T);
  ok("consigne lue détectée", !bad.ok && bad.extra.includes("aloud"));
  ok("petite erreur de transcription tolérée", compareTranscript(T, "Pick your domain and start your 1st course today.").ok);

  const mem = { saved: [] as string[] };
  const store2 = { async save(p: string) { mem.saved.push(p); }, async insertAsset() { return "00000000-0000-4000-8000-000000000001"; }, async removeOld() {} };
  const levels: number[] = [];
  const synth2 = async (_t: string, _v: string, _s: number, o: any) => { levels.push(o.styleLevel); return { wav: pcmToWav(new Uint8Array(24000 * 2 * 4), 24000), durationSec: 4, sampleRate: 24000 }; };
  let verifyCalls = 0;
  const verifyBadThenOk = async () => (++verifyCalls < 2 ? { ok: false, extra: ["read", "aloud"], heardWords: 14 } : { ok: true, extra: [], heardWords: 9 });
  const base = { settings: DEFAULT_VOICE, language: "en", userId: "u", projectId: "p", model: "m", synth: synth2, pauseMs: 0, store: store2 };
  const r1 = await generateVoices({ ...base, scenes: [{ id: "a", narration: T }], verify: verifyBadThenOk });
  ok("voix défectueuse régénérée avec un style plus court", levels.join(",") === "0,1" && r1.audio.has("a") && r1.audio.get("a")!.verified === true);
  ok("mots/s réels mesurés sur la transcription", r1.audio.get("a")!.wordsPerSec === Math.round(9 / 4 * 100) / 100);
  levels.length = 0;
  const r2 = await generateVoices({ ...base, scenes: [{ id: "b", narration: T }], verify: async () => ({ ok: false, extra: ["read", "aloud"], heardWords: 14 }) });
  ok("3 essais maximum puis échec clair, rien d'enregistré", levels.join(",") === "0,1,2" && !r2.audio.size && /non conforme après 3 essais.*aloud/.test(r2.errors[0]));
  const old = { ...r1.audio.get("a")!, defect: "consigne lue" };
  levels.length = 0;
  const r3 = await generateVoices({ ...base, scenes: [{ id: "a", narration: T, audio: old }, { id: "c", narration: T, audio: r1.audio.get("a")! }], verify: async () => ({ ok: true, extra: [], heardWords: 9 }) });
  ok("voix marquée défectueuse régénérée, voix saine conservée", r3.audio.has("a") && !r3.audio.has("c") && !r3.audio.get("a")!.defect);
}
