import fs from "node:fs";
import { takeFiles, importFiles, importMessages, type UploadApi, type AssetInsert } from "../src/lib/upload";

const ok = (n: string, c: boolean, extra = "") => { console.log(c ? "OK   " : "ÉCHEC", n, extra); if (!c) process.exitCode = 1; };
const tick = () => new Promise((r) => setTimeout(r, 0));

// Faux <input type="file"> : comme dans le navigateur, input.files est une liste « vivante »
// (toujours le même objet) qui se vide quand on écrit input.value = "".
function fakeInput(files: File[]) {
  const live: File[] = [...files];
  return {
    get files() { return live; },
    get value() { return live.length ? `C:\\fakepath\\${live[0].name}` : ""; },
    set value(v: string) { if (v === "") live.length = 0; },
  };
}
const png = fs.readFileSync("../public/samples/ecran1.png");
const img = (name: string) => new File([png], name, { type: "image/png" });
const text = (name: string) => new File(["pas une image"], name, { type: "image/png" });

// ---------- 1. Le bug d'origine, reproduit ----------
{
  const input = fakeInput([img("a.png"), img("b.png")]);
  let seen = -1;
  const oldOnFiles = async (files: ArrayLike<File> | null) => { await tick(); seen = Array.from(files ?? []).length; }; // lit après un await
  oldOnFiles(input.files); input.value = ""; // ancien onChange
  await tick(); await tick();
  ok("bug reproduit : l'ancien code ne voit plus aucun fichier", seen === 0);
}

// ---------- 2. Le correctif : copie avant de vider ----------
{
  const input = fakeInput([img("a.png"), img("b.png")]);
  let seen: File[] = [];
  const onFiles = async (files: File[]) => { await tick(); seen = files; };
  onFiles(takeFiles(input));
  await tick(); await tick();
  ok("correctif : les 2 fichiers survivent au vidage", seen.length === 2 && seen[0].name === "a.png");
  ok("correctif : le champ est bien vidé (même fichier re-sélectionnable)", input.value === "" && input.files.length === 0);
  ok("takeFiles accepte files = null", takeFiles({ files: null, value: "" }).length === 0);
}

// ---------- 3. Import : un fichier ne compte que s'il est envoyé ET enregistré ----------
function fakeApi(opts: { failUpload?: string; failInsert?: string; noRow?: string } = {}) {
  const stored = new Map<string, File>(); const rows: AssetInsert[] = []; const removed: string[] = [];
  let n = 0;
  const api: UploadApi = {
    async upload(path, file) {
      if (file.name === opts.failUpload) return { error: { message: "quota dépassé" } };
      stored.set(path, file); return { error: null };
    },
    async insert(row) {
      if (row.filename === opts.failInsert) return { id: null, error: { message: "violation RLS" } };
      if (row.filename === opts.noRow) return { id: null, error: null };
      rows.push(row); return { id: `id-${++n}`, error: null };
    },
    async remove(path) { removed.push(path); stored.delete(path); },
  };
  return { api, stored, rows, removed };
}
let k = 0;
const ctx = { userId: "u1", projectId: "p1", startPosition: 3, asLogo: false, uuid: () => `k${++k}` };

{
  const f = fakeApi(); k = 0;
  const input = fakeInput([img("Écran 1.png"), img("ecran2.png")]);
  const r = await importFiles(takeFiles(input), ctx, f.api);
  const m = importMessages(r);
  ok("2 fichiers envoyés dans le stockage", f.stored.size === 2);
  ok("2 lignes créées dans assets", f.rows.length === 2 && f.rows[0].position === 3 && f.rows[1].position === 4);
  ok("chemin = utilisateur/projet/…", f.rows[0].storage_path === "u1/p1/k1-Ecran_1.png" && f.rows[0].mime_type === "image/png");
  ok("message vert avec le nombre", m.ok === "2 fichier(s) importé(s)." && m.err === null);
}
{
  const r = await importFiles([], ctx, fakeApi().api);
  const m = importMessages(r);
  ok("liste vide : erreur claire, aucun succès", m.ok === null && !!m.err && m.err.includes("Aucun fichier reçu"));
}
{
  const f = fakeApi();
  const m = importMessages(await importFiles([text("faux.png")], ctx, f.api));
  ok("fichier invalide seul : aucun succès", m.ok === null && !!m.err?.includes("Aucun fichier importé") && f.rows.length === 0);
}
{
  const f = fakeApi();
  const m = importMessages(await importFiles([img("bon.png"), text("faux.png")], ctx, f.api));
  ok("import partiel : 1 succès + 1 erreur", m.ok === "1 fichier(s) importé(s)." && !!m.err?.includes("faux.png") && !m.err.includes("Aucun fichier importé"));
}
{
  const f = fakeApi({ failUpload: "a.png" });
  const m = importMessages(await importFiles([img("a.png")], ctx, f.api));
  ok("échec d'envoi : aucun succès, aucune ligne", m.ok === null && f.rows.length === 0 && !!m.err?.includes("envoi impossible"));
}
{
  const f = fakeApi({ failInsert: "a.png" });
  const m = importMessages(await importFiles([img("a.png")], ctx, f.api));
  ok("échec d'enregistrement : fichier retiré du stockage, aucun succès", m.ok === null && f.removed.length === 1 && f.stored.size === 0);
}
{
  const f = fakeApi({ noRow: "a.png" });
  const m = importMessages(await importFiles([img("a.png")], ctx, f.api));
  ok("aucune ligne renvoyée : pas compté comme importé", m.ok === null && f.removed.length === 1);
}
{
  const f = fakeApi();
  await importFiles([img("logo.png")], { ...ctx, asLogo: true }, f.api);
  ok("option logo respectée", f.rows[0].kind === "logo");
}
