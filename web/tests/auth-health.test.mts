import { readFileSync } from "node:fs";
import { LINK_INVALID, RESET_PATH, RESET_SENT, loginError, passwordProblem, serviceError, updateError } from "../src/lib/auth-messages";
import { databaseUp, HEALTH_TTL_MS } from "../src/lib/health";
import { PRIVATE, config } from "../src/proxy";
const ok = (n: string, c: boolean) => { console.log(c ? "OK   " : "ÉCHEC", n); if (!c) process.exitCode = 1; };
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

// Mot de passe oublié
ok("mot de passe : 8 caractères, deux champs identiques", passwordProblem("court", "court") !== null && passwordProblem("12345678", "12345679") !== null && passwordProblem("12345678", "12345678") === null);
ok("connexion : messages en français", loginError({ code: "invalid_credentials", status: 400 }) === "E-mail ou mot de passe incorrect.");
ok("base en pause : panne signalée, pas « mot de passe incorrect »", /ne répond pas/.test(loginError({ message: "Failed to fetch" })) && /ne répond pas/.test(loginError({ status: 503 })));
ok("trop de demandes", /Patientez/.test(serviceError({ status: 429 }) ?? ""));
ok("une erreur liée au compte n'est pas révélée", serviceError({ status: 400, code: "email_address_not_authorized" }) === null && serviceError({ status: 404 }) === null && /^Si un compte existe/.test(RESET_SENT));
ok("lien expiré", updateError({ status: 401 }) === LINK_INVALID);
ok("pages publiques", [RESET_PATH, "/mot-de-passe-oublie"].every((p) => !PRIVATE.some((x) => p.startsWith(x))));
ok("lien sur la page de connexion", read("src/app/login/page.tsx").includes('href="/mot-de-passe-oublie"'));
ok("lien utilisable dans un autre navigateur, session non enregistrée", /flowType: "implicit", persistSession: false/.test(read("src/lib/supabase/recovery.ts")));
ok("images du carrousel hors du proxy", !new RegExp(`^${config.matcher[0]}$`).test("/hero/01-demonstration.webp"));

// Page de santé
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://x.test"; process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "pk";
let calls = 0; const reply = (status: number) => (async () => { calls++; return new Response("[]", { status }); }) as unknown as typeof fetch;
ok("base en panne : faux", !(await databaseUp(reply(503), 1)));
ok("délai dépassé : faux", !(await databaseUp((async () => { throw new Error("timeout"); }) as unknown as typeof fetch, 2)));
ok("base active : vrai", await databaseUp(reply(200), 3));
calls = 0; await databaseUp(reply(200), 4); ok("résultat gardé 60 s", calls === 0);
await databaseUp(reply(200), 4 + HEALTH_TTL_MS); ok("puis nouvelle lecture", calls === 1);

// Google
const cb = read("src/app/auth/callback/route.ts"), gb = read("src/components/GoogleButton.tsx");
ok("Google : retour public, session créée côté serveur", !PRIVATE.some((x) => "/auth/callback".startsWith(x)) && /exchangeCodeForSession\(code\)/.test(cb) && /\/login\?erreur=google/.test(cb));
ok("Google : bouton caché tant que le fournisseur n'est pas activé", /external\?\.google === true/.test(gb) && /if \(!enabled\) return null/.test(gb));
ok("Google : bouton officiel, code à usage unique, secours", /accounts\.google\.com\/gsi\/client/.test(gb) && /nonce: hashed/.test(gb) && /signInWithIdToken\(\{ provider: "google", token: r\.credential, nonce \}\)/.test(gb) && /official === "failed" &&/.test(gb) && !/GOCSPX/.test(gb));
