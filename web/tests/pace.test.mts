import http from "node:http";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { pcmToWav, wavInfo } from "../src/lib/tts";
import { tightenVoice } from "../src/lib/audio-fx";
import { DURATIONS, wordBudget, countWords } from "../src/lib/pace";
import { generateVoices, DEFAULT_VOICE } from "../src/lib/voice";
import { shortenNarrations, buildStoryboard } from "../src/lib/scenarist";

const ok = (n: string, c: boolean, extra = "") => { console.log(c ? "OK   " : "ÉCHEC", n, extra); if (!c) process.exitCode = 1; };
const R = 24000;
// Audio de test : silence + son (« voix ») + silence.
function speechLike(silenceSec: number, voiceSec: number) {
  const n = Math.round(R * (2 * silenceSec + voiceSec)), pcm = Buffer.alloc(n * 2);
  for (let i = Math.round(R * silenceSec); i < Math.round(R * (silenceSec + voiceSec)); i++)
    pcm.writeInt16LE(Math.round(12000 * Math.sin(i / 6) * (0.6 + 0.4 * Math.sin(i / 900))), i * 2);
  return pcmToWav(new Uint8Array(pcm), R);
}

ok("durée 150 s disponible", (DURATIONS as readonly number[]).includes(150) && (DURATIONS as readonly number[]).includes(180));
ok("budget de mots = durée × 2,3", wordBudget(6) === 13 && wordBudget(10) === 23 && countWords("  un  deux trois ") === 3);

// Voix lente : 6 mots en 4 s de son (1,5 mot/s) + 1 s de silence de chaque côté.
const slow = await tightenVoice(speechLike(1, 4), "one two three four five six");
ok("silences de début et fin supprimés + accélération plafonnée à 1,3", slow.tempo === 1.3 && Math.abs(slow.durationSec - 4 / 1.3) < 0.15, `(${slow.durationSec.toFixed(2)} s, ×${slow.tempo})`);
fs.mkdirSync("../out", { recursive: true }); fs.writeFileSync("../out/voix-acceleree.wav", slow.wav);
const probe = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", "../out/voix-acceleree.wav"]).toString());
ok("durée finale réelle confirmée par ffprobe", Math.abs(probe - slow.durationSec) < 0.02, `(${probe} s)`);
// Voix déjà rapide : 12 mots en 4 s (3 mots/s) : seulement les silences retirés.
const fast = await tightenVoice(speechLike(0.8, 4), Array(12).fill("mot").join(" "));
ok("voix assez rapide : pas d'accélération", fast.tempo === 1 && Math.abs(fast.durationSec - 4) < 0.25 && fast.wordsPerSec >= 2.8, `(${fast.durationSec.toFixed(2)} s)`);
// Accélération modérée : 7 mots en 4 s (1,75 mot/s) → ×1,31 plafonné… 2,3/1,75 = 1,31 → 1,3 ; 7,5 mots/4 s → ×1,23
const mid = await tightenVoice(speechLike(0.5, 4), "a b c d e f g h");
ok("facteur calculé pour viser 2,3 mots/s", mid.tempo > 1 && mid.tempo <= 1.3 && Math.abs(mid.wordsPerSec - 2.3) < 0.1, `(×${mid.tempo}, ${mid.wordsPerSec} mots/s)`);

// Régénération : seules les scènes dont le texte a changé.
const audio = (text: string) => ({ assetId: "00000000-0000-4000-8000-000000000001", storagePath: "p", durationSec: 2, text, voice: "Kore", tone: "calme", speed: 1, model: "m", subtitles: [], generatedAt: "" });
const done: string[] = [];
const synth = async (t: string) => { done.push(t); return { wav: speechLike(0.2, 1), durationSec: 1.4, sampleRate: R }; };
const store = { async save() {}, async insertAsset() { return "00000000-0000-4000-8000-000000000002"; }, async removeOld() {} };
const res = await generateVoices({ scenes: [{ id: "s1", narration: "inchangé", audio: audio("inchangé") }, { id: "s2", narration: "nouveau texte", audio: audio("ancien texte") }, { id: "s3", narration: "sans voix" }],
  settings: DEFAULT_VOICE, language: "en", userId: "u", projectId: "p", model: "m", synth, store, pauseMs: 0, tighten: tightenVoice });
ok("seules les scènes au texte modifié (ou sans voix) sont régénérées", done.join("|") === "nouveau texte|sans voix" && !res.audio.has("s1"));
ok("débit et accélération enregistrés", typeof res.audio.get("s2")?.wordsPerSec === "number" && typeof res.audio.get("s2")?.tempo === "number");

// Raccourcir les textes (faux Gemini)
let reply: any = null; let seen: any = null;
const srv = http.createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
  seen = JSON.parse(b); res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(reply) }] } }] })); }); }).listen(0);
await new Promise((r) => srv.once("listening", r));
process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(srv.address() as any).port}`; process.env.GEMINI_API_KEY = "k"; delete process.env.GEMINI_API_KEY_2;
const A = "11111111-1111-4111-8111-111111111111";
const screens = [{ assetId: A, storagePath: "x", filename: "x", analysis: { screenName: "Home", summary: "", visibleTexts: ["Courses"], uiElements: [], features: ["Course list"], ambiguities: [] } }];
const long = "Welcome to Learning Local, the friendly app where you can browse many courses and learn new skills every single day with ease.";
reply = { rewrites: [{ number: 2, narration: "Browse courses and learn new skills daily." }, { number: 3, narration: "Still far too long for this tiny scene budget here." }] };
const props = await shortenNarrations([
  { id: "s1", narration: "Short text.", durationSec: 5, assetId: A },
  { id: "s2", narration: long, durationSec: 5, assetId: A },
  { id: "s3", narration: long, durationSec: 2, assetId: A },
], screens, "en");
const sent = JSON.parse(seen.contents[0].parts[0].text.split("\n").slice(2).join("\n"));
ok("seuls les textes trop longs sont envoyés, avec leur budget", sent.length === 2 && sent[0].number === 2 && sent[0].maxWords === 11 && sent[0].screen.features[0] === "Course list");
ok("avant/après proposé, dans le budget", props[0].id === "s2" && props[0].before === long && props[0].fits && props[0].words === 7);
ok("proposition encore trop longue signalée", props[1].id === "s3" && !props[1].fits);
ok("aucun texte trop long → aucune demande", (await shortenNarrations([{ id: "s1", narration: "Hi.", durationSec: 5, assetId: A }], screens, "en")).length === 0);
srv.close();

// Le Scénariste signale les narrations au-delà du budget
const sb = buildStoryboard({ background: { candidate: 1, rationale: "" }, warnings: [], scenes: [
  { screenNumber: 1, durationSec: 4, title: "T", caption: "", narration: long, animation: "none", transition: "fade", highlightElement: -1, features: [] }] },
  screens as any, { name: "P", description: "", objective: "", prompt: "", duration_sec: 150, language: "en", style: "tutoriel" }, "m", []);
ok("budget dépassé signalé par le Scénariste", sb.warnings.some((w) => w.includes("budget de 9")));
