import http from "node:http";
import { dispatchRender, githubConfigured } from "../src/lib/github";
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };

let status = 204; let seen: any = null;
const srv = http.createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(b) };
    res.statusCode = status; res.end(status === 204 ? "" : JSON.stringify({ message: "Resource not accessible by personal access token" }));
  });
}).listen(0);
await new Promise((r) => srv.once("listening", r));
process.env.GITHUB_API_URL = `http://127.0.0.1:${(srv.address() as any).port}`;

delete process.env.GITHUB_TOKEN;
ok("sans jeton : non configuré", !githubConfigured());
try { await dispatchRender("p", "r"); ok("sans jeton : erreur claire", false); } catch (e) { ok("sans jeton : erreur claire", String(e).includes("GITHUB_TOKEN")); }
process.env.GITHUB_TOKEN = "ghp_test";
await dispatchRender("11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222");
ok("workflow render.yml lancé sur main", seen.url === "/repos/doappnew/L-IA-Vid-o-/actions/workflows/render.yml/dispatches" && seen.body.ref === "main");
ok("ID du projet et de la demande transmis", seen.body.inputs.project_id.startsWith("1111") && seen.body.inputs.render_id.startsWith("2222"));
ok("jeton en en-tête uniquement", seen.auth === "Bearer ghp_test" && !seen.url.includes("ghp_test"));
status = 403;
try { await dispatchRender("p", "r"); ok("refus GitHub expliqué", false); } catch (e) { ok("refus GitHub expliqué, sans jeton affiché", String(e).includes("403") && String(e).includes("Actions") && !String(e).includes("ghp_test")); }
srv.close();
