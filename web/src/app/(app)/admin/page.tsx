import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/admin";
import { configStatus } from "@/lib/config";
import { bgConfig } from "@/lib/bg-removal";
import { STUDIOS, studioOf } from "@/lib/studios";
import { getSettings, type Plan } from "@/lib/account";
import { decideRequest, savePlan, saveSettings, setBlocked, setBonus, setPlan, setStudio } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Administration · DoneStudio-AI" };

const VIEWS = { resume: "Résumé", demandes: "Demandes", comptes: "Comptes", formules: "Formules", studios: "Studios", infos: "Informations", journal: "Journal" } as const;
type View = keyof typeof VIEWS;
type SB = Awaited<ReturnType<typeof supabaseServer>>;
const when = (d: string | null) => (d ? new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Porto-Novo" }) : "jamais");
const day = (d: string) => new Date(d).toLocaleDateString("fr-FR");
const STATUS: Record<string, string> = { queued: "en attente", running: "en cours", done: "terminé", failed: "échec", pending: "En attente", approved: "Acceptée", refused: "Refusée" };

async function rpc<T>(sb: SB, fn: string, args?: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await sb.rpc(fn, args);
  return error ? null : (data as T);
}
const Unavailable = () => <p className="err">Données indisponibles pour le moment. Rechargez la page dans un instant.</p>;

async function Overview({ sb }: { sb: SB }) {
  type Render = { id: string; status: string; progress: number; kind: string; error: string | null; created_at: string; name: string; studio: string; email: string };
  const o = await rpc<Record<string, number> & { lastRenders: Render[] }>(sb, "admin_overview");
  const c = configStatus(), bg = bgConfig();
  const mark = (b: boolean) => (b ? "✓" : "✕");
  if (!o) return <Unavailable />;
  return (
    <>
      <div className="tiles">
        {([["Comptes", o.users, `${o.usersWeek} cette semaine`], ["Abonnés", o.subscribers, `${o.blocked} suspendu(s)`], ["Vidéos ce mois-ci", o.rendersMonth, `${o.failedMonth} échec(s)`], ["Stockage", `${o.storageMb} Mo`, `${o.aiToday} demandes IA aujourd'hui`]] as const).map(([l, v, s]) => (
          <div key={l} className="card tile"><span className="mut">{l}</span><strong>{v}</strong><span className="mut">{s}</span></div>
        ))}
      </div>
      {o.pending > 0 && <Link className="card notice row" href="/admin?vue=demandes"><strong>{o.pending} demande(s) d'abonnement à traiter</strong><span>→</span></Link>}
      <h2 className="sec">Derniers rendus</h2>
      <ul className="card rows">
        {o.lastRenders.map((r) => (
          <li key={r.id}><div><strong>{r.name}</strong><p className="mut">{r.email} · {studioOf(r.studio).label}{r.kind === "preview" ? " · aperçu" : ""} · {when(r.created_at)}{r.error && ` · ${r.error.slice(0, 90)}`}</p></div>
            <span className={`state ${r.status === "done" ? "s-done" : r.status === "failed" ? "s-failed" : "s-rendering"}`}>{STATUS[r.status] ?? r.status}{r.status === "running" ? ` ${r.progress} %` : ""}</span></li>
        ))}
        {!o.lastRenders.length && <li className="mut">Aucun rendu.</li>}
      </ul>
      <h2 className="sec">Configuration du serveur</h2>
      <div className="card cfg"><ul className="mut">
        <li>{mark(c.supabase)} Supabase</li>
        <li>{mark(c.gemini)} Gemini ({c.geminiModel}), {c.geminiSecondKey ? "2 clés" : "1 clé"}</li>
        <li>{mark(c.github)} Rendu vidéo (GITHUB_TOKEN)</li>
        <li>{mark(bg.some((b) => b.configured))} Remplacement de décor (REPLICATE_API_TOKEN)</li>
      </ul></div>
    </>
  );
}

async function Requests({ sb }: { sb: SB }) {
  type Req = { id: string; contact: string; message: string; status: string; created_at: string; email: string; plan_name: string; price_label: string };
  const list = await rpc<Req[]>(sb, "admin_requests");
  if (!list) return <Unavailable />;
  if (!list.length) return <p className="card mut">Aucune demande pour le moment.</p>;
  return list.map((r) => (
    <div key={r.id} className="card">
      <div className="row"><strong className="wrap-any">{r.email}</strong><span className={`state ${r.status === "approved" ? "s-done" : r.status === "refused" ? "s-failed" : "s-rendering"}`}>{STATUS[r.status]}</span></div>
      <p>{r.plan_name} · {r.price_label}</p>
      <p className="mut wrap-any">Contact : {r.contact} · {when(r.created_at)}{r.message && <><br />« {r.message} »</>}</p>
      {r.status === "pending" && (
        <form action={decideRequest} className="inline">
          <input type="hidden" name="id" value={r.id} />
          <label>Durée<select name="months" defaultValue="1">{[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m} mois</option>)}</select></label>
          <button className="btn" name="decision" value="oui">Paiement reçu, activer</button>
          <button className="btn ghost" name="decision" value="non">Refuser</button>
        </form>
      )}
    </div>
  ));
}

async function Accounts({ sb, q }: { sb: SB; q: string }) {
  type User = { id: string; email: string; created_at: string; last_sign_in_at: string | null; confirmed: boolean; admin: boolean; plan_id: string; plan_name: string; plan_until: string | null; blocked: boolean; blocked_reason: string; bonus: number; renders: number; ai: number; storage_mb: number; projects: number };
  const [list, { data: plans }] = await Promise.all([rpc<User[]>(sb, "admin_users", { p_search: q }), sb.from("plans").select("id,name").order("position")]);
  return (
    <>
      <form className="search" action="/admin"><input type="hidden" name="vue" value="comptes" /><input name="q" type="search" defaultValue={q} placeholder="Rechercher un e-mail" aria-label="Rechercher un e-mail" /><button className="btn ghost">Chercher</button></form>
      {!list ? <Unavailable /> : !list.length ? <p className="card mut">Aucun compte trouvé.</p> : list.map((u) => (
        <details key={u.id} className="card">
          <summary><span className="item-main"><strong>{u.email}</strong><span className="mut">{u.admin ? "Administrateur" : u.plan_name}{u.plan_id !== "free" && u.plan_until && ` jusqu'au ${day(u.plan_until)}`} · {u.renders} vidéo(s) ce mois-ci</span></span>
            {u.blocked && <span className="state s-failed">Suspendu</span>}</summary>
          <p className="mut">Inscrit le {day(u.created_at)}{!u.confirmed && " · e-mail non confirmé"} · dernière connexion : {when(u.last_sign_in_at)}<br />{u.projects} projet(s) · {u.ai} demandes IA aujourd'hui · {u.storage_mb} Mo{u.blocked && u.blocked_reason && <><br />Motif : {u.blocked_reason}</>}</p>
          {!u.admin && (
            <>
              <form action={setPlan} className="inline"><input type="hidden" name="user" value={u.id} /><input type="hidden" name="q" value={q} />
                <label>Formule<select name="plan" defaultValue={u.plan_id}>{(plans ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                <label>Durée<select name="months" defaultValue="1">{[1, 3, 6, 12].map((m) => <option key={m} value={m}>{m} mois</option>)}<option value="0">Sans fin</option></select></label>
                <button className="btn">Appliquer</button></form>
              <form action={setBonus} className="inline"><input type="hidden" name="user" value={u.id} />
                <label>Vidéos offertes<input name="bonus" type="number" min={0} max={1000} required defaultValue={u.bonus} /></label><button className="btn ghost">Enregistrer</button></form>
              <form action={setBlocked} className="inline"><input type="hidden" name="user" value={u.id} /><input type="hidden" name="blocked" value={u.blocked ? "0" : "1"} />
                {!u.blocked && <label>Motif, affiché au client<input name="reason" maxLength={200} required /></label>}
                <button className={`btn ghost${u.blocked ? "" : " danger"}`}>{u.blocked ? "Réactiver le compte" : "Suspendre le compte"}</button></form>
            </>
          )}
        </details>
      ))}
    </>
  );
}

async function Plans({ sb }: { sb: SB }) {
  const { data } = await sb.from("plans").select("*").order("position");
  if (!data) return <Unavailable />;
  return (
    <>
      <p className="mut">Une formule sans prix reste cachée aux clients. Écrivez le prix comme vous voulez l'afficher, par exemple « 5 000 FCFA / mois ».</p>
      {(data as Plan[]).map((p) => (
        <form key={p.id} action={savePlan} className="card">
          <input type="hidden" name="id" value={p.id} />
          <div className="two"><label>Nom<input name="name" required maxLength={40} defaultValue={p.name} /></label><label>Prix affiché<input name="price" maxLength={60} defaultValue={p.price_label} placeholder="Caché si vide" /></label></div>
          <label>Description<input name="description" maxLength={200} defaultValue={p.description} /></label>
          <div className="two">
            {([["renders", "Vidéos par mois", p.renders_month], ["ai", "Demandes IA par jour", p.ai_day], ["bg", "Décors par mois", p.bg_month], ["storage", "Stockage (Mo)", p.storage_mb]] as const).map(([n, l, v]) => (
              <label key={n}>{l}<input name={n} type="number" min={0} max={10000} required defaultValue={v} /></label>
            ))}
          </div>
          <button className="btn wide">Enregistrer « {p.name} »</button>
        </form>
      ))}
    </>
  );
}

async function StudioSwitches({ sb }: { sb: SB }) {
  const { data } = await sb.from("studio_access").select("studio,open");
  if (!data) return <Unavailable />;
  const open = new Set(data.filter((d) => d.open).map((d) => d.studio));
  return (
    <>
      <p className="mut">Essayez un studio vous-même avant de l'ouvrir. Un studio fermé affiche « Bientôt » aux clients ; vous y avez toujours accès.</p>
      <ul className="card rows">
        {STUDIOS.map((s) => (
          <li key={s.id}><div><strong>{s.label}</strong><p className="mut">{!s.adminOnly || open.has(s.id) ? "Ouvert à tous" : "Fermé au public"}</p></div>
            {s.adminOnly && <form action={setStudio}><input type="hidden" name="studio" value={s.id} /><input type="hidden" name="open" value={open.has(s.id) ? "0" : "1"} />
              <button className={`btn${open.has(s.id) ? " ghost" : ""}`} aria-label={`${open.has(s.id) ? "Fermer" : "Ouvrir"} : ${s.label}`}>{open.has(s.id) ? "Fermer" : "Ouvrir"}</button></form>}</li>
        ))}
      </ul>
    </>
  );
}

async function Infos() {
  const s = await getSettings();
  return (
    <form action={saveSettings} className="card">
      <p className="mut" style={{ marginTop: 0 }}>Ces informations sont publiques : elles s'affichent dans les conditions d'utilisation, la page de confidentialité et la page d'abonnement.</p>
      <label>Nom de l'éditeur (vous ou votre entreprise)<input name="publisher" maxLength={120} defaultValue={s.publisher} /></label>
      <label>Pays<input name="country" maxLength={60} defaultValue={s.country} /></label>
      <label>E-mail de contact<input name="contact_email" type="email" maxLength={120} defaultValue={s.contact_email} /></label>
      <label>Téléphone ou WhatsApp<input name="contact_phone" maxLength={40} defaultValue={s.contact_phone} /></label>
      <label>Comment payer (affiché aux clients)<textarea name="payment_info" maxLength={600} defaultValue={s.payment_info} placeholder="Envoyez le montant par Mobile Money au numéro …, puis indiquez la référence du paiement dans votre demande." /></label>
      <button className="btn wide">Enregistrer</button>
    </form>
  );
}

async function Journal({ sb }: { sb: SB }) {
  const list = await rpc<{ id: number; action: string; target: string | null; detail: Record<string, unknown>; created_at: string; email: string | null }[]>(sb, "admin_log_list");
  if (!list) return <Unavailable />;
  return (
    <ul className="card rows">
      {list.map((l) => <li key={l.id}><div><strong>{l.action}{l.target && ` : ${l.target}`}</strong><p className="mut wrap-any">{when(l.created_at)} · {l.email ?? "?"}{Object.entries(l.detail).map(([k, v]) => ` · ${k} : ${v === true ? "oui" : v === false ? "non" : v}`)}</p></div></li>)}
      {!list.length && <li className="mut">Aucune action enregistrée.</li>}
    </ul>
  );
}

export default async function Admin({ searchParams }: { searchParams: Promise<{ vue?: string; q?: string; ok?: string; erreur?: string }> }) {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) redirect("/login");
  if (!isAdminUser(data.user)) notFound(); // page invisible pour les autres comptes
  const p = await searchParams;
  const view: View = p.vue && p.vue in VIEWS ? (p.vue as View) : "resume";
  return (
    <main className="page">
      <Link className="mut" href="/account">← Compte</Link>
      <h1>Administration</h1>
      <nav className="chips" aria-label="Sections">
        {(Object.keys(VIEWS) as View[]).map((v) => <Link key={v} href={`/admin?vue=${v}`} aria-current={v === view ? "page" : undefined}>{VIEWS[v]}</Link>)}
      </nav>
      {p.ok && <p className="card okm" role="status">Enregistré.</p>}
      {p.erreur && <p className="card err" role="alert">Non enregistré : {p.erreur}</p>}
      {view === "resume" && <Overview sb={sb} />}
      {view === "demandes" && <Requests sb={sb} />}
      {view === "comptes" && <Accounts sb={sb} q={(p.q ?? "").slice(0, 100)} />}
      {view === "formules" && <Plans sb={sb} />}
      {view === "studios" && <StudioSwitches sb={sb} />}
      {view === "infos" && <Infos />}
      {view === "journal" && <Journal sb={sb} />}
    </main>
  );
}
