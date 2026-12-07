import http from "node:http";
import { geminiPost, QuotaError } from "../src/lib/gemini";
import { generateVoices, DEFAULT_VOICE } from "../src/lib/voice";

const ok = (n: string, c: boolean, extra = "") => { console.log(c ? "OK   " : "ÉCHEC", n, extra); if (!c) process.exitCode = 1; };
// Faux Gemini : chaque clé répond selon un scénario (429 avec retryDelay court, ou succès).
let plan: Record<string, number[]> = {}; const calls: string[] = [];
const srv = http.createServer((req, res) => {
  req.resume(); req.on("end", () => {
    const k = String(req.headers["x-goog-api-key"]); calls.push(k);
    const status = plan[k]?.shift() ?? 200;
    res.statusCode = status; res.setHeader("content-type", "application/json");
    res.end(status === 429
      ? JSON.stringify({ error: { code: 429, message: "Resource exhausted. Secret AIzaSyFAKEFAKEFAKEFAKE1234", details: [{ retryDelay: "0.05s" }] } })
      : status === 200 ? JSON.stringify({ ok: k }) : JSON.stringify({ error: { message: "Bad request.\nDétails" } }));
  });
}).listen(0);
await new Promise((r) => srv.once("listening", r));
process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(srv.address() as any).port}`;
process.env.GEMINI_API_KEY = "cle-A"; process.env.GEMINI_API_KEY_2 = "cle-B";

plan = { "cle-A": [429] }; calls.length = 0;
ok("429 sur la clé 1 → bascule immédiate sur la clé 2", (await geminiPost("x", {})).ok === "cle-B" && calls.join() === "cle-A,cle-B");

plan = { "cle-A": [429, 429], "cle-B": [429] }; calls.length = 0;
const t0 = Date.now(); const r = await geminiPost("x", {});
ok("les deux en 429 → attente du délai Google puis réessai", r.ok === "cle-B" && calls.length === 4 && Date.now() - t0 >= 45);

plan = { "cle-A": [429, 429, 429, 429], "cle-B": [429, 429, 429, 429] }; calls.length = 0;
let err: unknown; try { await geminiPost("x", {}); } catch (e) { err = e; }
ok("toujours 429 → 3 réessais puis message court", err instanceof QuotaError && calls.length === 8 && String((err as Error).message) === "Limite de Gemini atteinte, réessayez dans une minute.");

delete process.env.GEMINI_API_KEY_2;
plan = { "cle-A": [429] }; calls.length = 0;
ok("sans 2e clé : comportement d'avant + réessai", (await geminiPost("x", {})).ok === "cle-A" && calls.join() === "cle-A,cle-A");

plan = { "cle-A": [400] };
try { await geminiPost("x", {}); } catch (e) { err = e; }
ok("autre erreur : message court, sans JSON brut", String(err).includes("Gemini a répondu 400 : Bad request") && !String(err).includes("{"));
ok("aucune clé dans les messages", !String(err).includes("cle-A") && !String(new QuotaError()).includes("cle"));

// Voix : scène déjà générée conservée ; échec quota → message court, scènes faites gardées ; pause entre scènes.
const audio = { assetId: "00000000-0000-4000-8000-000000000001", storagePath: "p", durationSec: 2, text: "a", voice: "Kore", tone: "calme", speed: 1, model: "m", subtitles: [], generatedAt: "" };
let n = 0; const times: number[] = [];
const synth = async () => { times.push(Date.now()); if (++n === 2) throw new QuotaError(); return { wav: new Uint8Array(100), durationSec: 1, sampleRate: 24000 }; };
const store = { async save() {}, async insertAsset() { return "00000000-0000-4000-8000-000000000002"; }, async removeOld() {} };
const out = await generateVoices({ scenes: [{ id: "s1", narration: "a", audio }, { id: "s2", narration: "b" }, { id: "s3", narration: "c" }, { id: "s4", narration: "d" }],
  settings: DEFAULT_VOICE, language: "en", userId: "u", projectId: "p", model: "m", synth, store, pauseMs: 60 });
ok("scène déjà générée non régénérée", !out.audio.has("s1") && times.length === 3);
ok("échec quota : message court, autres scènes gardées", out.audio.has("s2") && out.audio.has("s4") && out.errors[0] === "Scène 3 : Limite de Gemini atteinte, réessayez dans une minute.");
ok("pause entre les demandes", times[1] - times[0] >= 55 && times[2] - times[1] >= 55);
srv.close();
