import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { STUDIOS, STUDIO_IDS, FORMATS, DEFAULT_STUDIO, SOON_LABEL, studioOf, openTo } from "../src/lib/studios";
import { Form } from "../src/lib/new-project";
import { StudioPicker } from "../src/components/StudioPicker";
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };

// Migration : rétrocompatible et alignée sur la liste des studios.
const sql = readFileSync(new URL("../../supabase/migrations/20261208_projects_studio.sql", import.meta.url), "utf8");
const code = sql.replace(/--.*$/gm, "");
ok("migration : studio par défaut demo", /studio text not null default 'demo'/.test(code));
ok("migration : format par défaut 16:9", /format text not null default '16:9'/.test(code));
ok("migration : settings jsonb par défaut {}", /settings jsonb not null default '\{\}'::jsonb/.test(code));
const inList = (re: RegExp) => [...(code.match(re)?.[1] ?? "").matchAll(/'([^']+)'/g)].map((m) => m[1]).sort().join();
ok("migration : contrainte = exactement les 6 studios du code", inList(/studio in \(([^)]*)\)/) === [...STUDIO_IDS].sort().join() && STUDIO_IDS.length === 6);
ok("migration : contrainte formats = formats du code", inList(/format in \(([^)]*)\)/) === [...FORMATS].sort().join());
ok("migration : rien de supprimé ni renommé", !/drop column|rename|drop table|delete from|update /i.test(code));
ok("migration : media_jobs pas encore créée", !/media_jobs/i.test(code));

// Liste des studios.
ok("6 studios, seul demo ouvert à tous", STUDIOS.length === 6 && STUDIOS.filter((s) => openTo(s, false)).map((s) => s.id).join() === "demo");
ok("5 nouveaux studios disponibles pour les administrateurs seulement", STUDIOS.filter((s) => s.adminOnly).length === 5 && STUDIOS.every((s) => openTo(s, true)));
ok("ancien projet sans studio → Démo d'application", studioOf(undefined).id === "demo" && studioOf(null).id === "demo" && studioOf("inconnu").id === "demo");

// Formulaire de création.
const base = { name: "Test", description: "", objective: "", prompt: "", duration_sec: 60, language: "fr", style: "tech-moderne", brand_primary: null, brand_secondary: null };
ok("création : demo accepté", Form.safeParse({ ...base, studio: DEFAULT_STUDIO }).success);
for (const s of STUDIOS.filter((x) => x.adminOnly)) {
  const r = Form.safeParse({ ...base, studio: s.id });
  ok(`création : « ${s.label} » refusé par le formulaire Démo`, !r.success);
}
ok("création : studio inconnu refusé", !Form.safeParse({ ...base, studio: "pirate" }).success);

// Page de création : rendu du choix du studio.
const html = renderToStaticMarkup(createElement(StudioPicker));
const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
ok("page : 6 choix de studio", radios.length === 6);
ok("page : Démo d'application cochée par défaut", radios.filter((r) => /checked/.test(r)).length === 1 && /value="demo"[^>]*checked|checked[^>]*value="demo"/.test(radios.find((r) => /checked/.test(r)) ?? ""));
ok("page : les 5 nouveaux studios ne sont pas cliquables", radios.filter((r) => /disabled/.test(r)).length === 5 && !/disabled/.test(radios.find((r) => r.includes('value="demo"')) ?? "disabled"));
ok("page : badge « Bientôt disponible » ×5", html.split(SOON_LABEL).length - 1 === 5);
const htmlAdmin = renderToStaticMarkup(createElement(StudioPicker, { isAdmin: true }));
ok("page (administrateur) : 6 studios cliquables, aucun « Bientôt »", !/ disabled=""/.test(htmlAdmin) && !htmlAdmin.includes(SOON_LABEL));
