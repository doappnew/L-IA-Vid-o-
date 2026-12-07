// Test de bout en bout dans un vrai navigateur (Chromium via Playwright) :
// sélection de 2 fichiers dans le vrai <input type="file">, puis contrôle des envois reçus
// par un faux serveur Supabase local, du message affiché et de la liste rechargée.
// Prérequis : build fait avec NEXT_PUBLIC_SUPABASE_URL=http://localhost:54399, puis
//   node tests/e2e-upload.mjs   (lance lui-même le faux Supabase et `next start`)
import http from "node:http";
import { spawn } from "node:child_process";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const SB_PORT = 54399, APP_PORT = 3199;
const USER = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "test@example.invalid" };
const PROJECT = { id: "22222222-2222-4222-8222-222222222222", user_id: USER.id, name: "Projet test import", description: "", objective: "", prompt: "",
  duration_sec: 30, language: "fr", style: "tech-moderne", status: "draft", brand_primary: null, brand_secondary: null };

// ---------- Faux Supabase : auth, REST (projects, assets, storyboards), stockage ----------
const uploads = []; const assets = [];
const sb = http.createServer((req, res) => {
  const chunks = []; req.on("data", (c) => chunks.push(c)); req.on("end", () => {
    const body = Buffer.concat(chunks);
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin ?? "*");
    res.setHeader("Access-Control-Allow-Headers", req.headers["access-control-request-headers"] ?? "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    res.setHeader("Access-Control-Expose-Headers", "content-range");
    if (req.method === "OPTIONS") return res.end();
    const url = new URL(req.url, "http://x");
    const json = (v, status = 200) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    const one = (req.headers.accept ?? "").includes("vnd.pgrst.object");
    if (url.pathname === "/auth/v1/user") return json(USER);
    if (url.pathname === "/rest/v1/projects") return one ? json(PROJECT) : json([PROJECT]);
    if (url.pathname === "/rest/v1/storyboards") return json([]);
    if (url.pathname === "/rest/v1/assets" && req.method === "GET") return json([...assets].sort((a, b) => a.position - b.position));
    if (url.pathname === "/rest/v1/assets" && req.method === "POST") {
      const row = { id: `33333333-3333-4333-8333-33333333333${assets.length}`, user_id: USER.id, analysis: null, palette: null, ...JSON.parse(body.toString()) };
      assets.push(row);
      return one ? json(row, 201) : json([row], 201);
    }
    if (url.pathname.startsWith("/storage/v1/object/sign/media")) {
      const { paths = [] } = JSON.parse(body.toString() || "{}");
      return json(paths.map((p) => ({ path: p, signedURL: `/object/sign/media/${p}?token=t`, error: null })));
    }
    if (url.pathname.startsWith("/storage/v1/object/media/") && req.method === "POST") {
      uploads.push({ path: decodeURIComponent(url.pathname.slice("/storage/v1/object/media/".length)), bytes: body.length });
      return json({ Key: url.pathname, Id: "obj" });
    }
    json({ message: `non simulé : ${req.method} ${url.pathname}` }, 404);
  });
}).listen(SB_PORT);

// ---------- Le site (build de production) ----------
const app = spawn("npx", ["next", "start", "-p", String(APP_PORT)], {
  cwd: path.resolve(import.meta.dirname, ".."), env: { ...process.env, PORT: String(APP_PORT) }, stdio: ["ignore", "pipe", "pipe"],
});
await new Promise((resolve, reject) => {
  app.stdout.on("data", (d) => { if (String(d).includes("Ready")) resolve(); });
  app.on("exit", (c) => reject(new Error(`next start terminé (${c})`)));
});

const ok = (n, c, extra = "") => { console.log(c ? "OK   " : "ÉCHEC", n, extra); if (!c) process.exitCode = 1; };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1 }); // taille d'un téléphone Android
  const session = { access_token: "jeton-test", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r", user: USER };
  await ctx.addCookies([{ name: "sb-localhost-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), domain: "localhost", path: "/" }]);
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`http://localhost:${APP_PORT}/projects/${PROJECT.id}`);
  ok("page projet affichée", await page.getByRole("heading", { name: PROJECT.name }).isVisible());

  const samples = path.resolve(import.meta.dirname, "../../public/samples");
  await page.setInputFiles("#files", [path.join(samples, "ecran1.png"), path.join(samples, "ecran2.png")]);
  const status = page.locator("p.okm[role=status]");
  await status.waitFor({ timeout: 15000 });
  ok("message vert avec le nombre", (await status.textContent()) === "2 fichier(s) importé(s).", `« ${await status.textContent()} »`);
  ok("2 fichiers reçus par le stockage", uploads.length === 2 && uploads.every((u) => u.bytes > 1000), JSON.stringify(uploads.map((u) => u.path)));
  ok("2 lignes créées dans assets", assets.length === 2 && assets[0].filename === "ecran1.png" && assets[1].filename === "ecran2.png");
  await page.getByText("ecran2.png", { exact: true }).waitFor({ timeout: 10000 });
  ok("liste rechargée : les 2 fichiers affichés", await page.getByText("ecran1.png", { exact: true }).isVisible() && await page.getByText("ecran2.png", { exact: true }).isVisible());
  await page.getByText("Mise à jour de la liste…").waitFor({ state: "detached", timeout: 10000 });
  ok("vérification de la liste terminée sans alerte", (await page.locator("p.err[role=alert]").count()) === 0);
  ok("champ fichier vidé", (await page.locator("#files").inputValue()) === "");
  await page.screenshot({ path: path.resolve(import.meta.dirname, "../../out/import-ok.png"), fullPage: true });

  // Sélection vide (annulation) : erreur claire, aucun succès.
  await page.reload();
  await page.setInputFiles("#files", []);
  const alert = page.locator("p.err[role=alert]");
  await alert.waitFor({ timeout: 5000 }).catch(() => {});
  ok("sélection vide : erreur claire, aucun succès", (await alert.count()) === 1 && (await page.locator("p.okm[role=status]").count()) === 0,
    `« ${(await alert.count()) ? await alert.textContent() : "aucun message"} »`);
  ok("aucune erreur JavaScript", errors.length === 0, errors.join(" | "));
} finally {
  await browser.close(); app.kill(); sb.close();
}
