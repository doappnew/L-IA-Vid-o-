import http from "node:http";
import fs from "node:fs";
import { analyzeImage, NotConfiguredError } from "../src/lib/gemini";
import { sniffMime, safeName } from "../src/lib/files";

let mode = "ok"; let seen: any = null;
const good = { screenName: "Accueil", summary: "Écran d'accueil avec un bouton Commencer.", visibleTexts: ["Accueil", "Commencer"],
  uiElements: [{ label: "Commencer", type: "button", x: 0.15, y: 0.88, w: 0.7, h: 0.06 }], features: ["Démarrage"], ambiguities: [] };
const srv = http.createServer((req, res) => {
  let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
    seen = { url: req.url, key: req.headers["x-goog-api-key"], body: JSON.parse(body) };
    if (mode === "http500") { res.statusCode = 500; return res.end("boom"); }
    const text = mode === "bad" ? JSON.stringify({ screenName: "x" }) : JSON.stringify(good);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));
  });
}).listen(0);
await new Promise((r) => srv.once("listening", r));
process.env.GEMINI_BASE_URL = `http://127.0.0.1:${(srv.address() as any).port}`;
const img = new Uint8Array(fs.readFileSync("../public/samples/ecran1.png"));
const ctx = { name: "Test", description: "" };
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };

delete process.env.GEMINI_API_KEY;
try { await analyzeImage(img, "image/png", ctx); ok("sans clé -> erreur explicite", false); } catch (e) { ok("sans clé -> NotConfiguredError", e instanceof NotConfiguredError); }

process.env.GEMINI_API_KEY = "cle-test";
const r = await analyzeImage(img, "image/png", ctx);
ok("réponse valide parsée", r.screenName === "Accueil" && r.uiElements[0].label === "Commencer");
ok("clé envoyée en en-tête (pas dans l'URL)", seen.key === "cle-test" && !seen.url.includes("cle-test"));
ok("image envoyée en base64", seen.body.contents[0].parts[1].inline_data.mime_type === "image/png" && seen.body.contents[0].parts[1].inline_data.data.length > 1000);
ok("sortie JSON structurée demandée", seen.body.generationConfig.responseMimeType === "application/json");
mode = "bad";
try { await analyzeImage(img, "image/png", ctx); ok("réponse mal formée rejetée", false); } catch { ok("réponse mal formée rejetée", true); }
mode = "http500";
try { await analyzeImage(img, "image/png", ctx); ok("erreur HTTP remontée", false); } catch (e) { ok("erreur HTTP remontée", String(e).includes("500")); }

ok("signature PNG détectée", sniffMime(img) === "image/png");
ok("faux PNG (texte) refusé", sniffMime(new TextEncoder().encode("<script>alert(1)</script>")) === null);
ok("nom de fichier nettoyé", safeName("Écran d'accueil (1).png") === "Ecran_d_accueil_1_.png");
srv.close();
