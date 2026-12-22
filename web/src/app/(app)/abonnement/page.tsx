import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { getAccount, getSettings, type Plan } from "@/lib/account";
import { requestPlan } from "./actions";

export const metadata = { title: "Abonnement · DoneStudio-AI" };
const date = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function Meter({ label, used, max }: { label: string; used: number; max: number }) {
  return (
    <div className="meter">
      <div className="row"><span>{label}</span><strong>{used} / {max}</strong></div>
      <progress value={Math.min(used, max)} max={Math.max(max, 1)} aria-label={label} />
    </div>
  );
}

const includes = (p: Plan) => [
  `${p.renders_month} vidéo(s) par mois`, `${p.ai_day} demandes à l'IA par jour`,
  p.bg_month ? `${p.bg_month} remplacement(s) de décor par mois` : "", `${p.storage_mb} Mo de stockage`,
].filter(Boolean);

export default async function Subscription({ searchParams }: { searchParams: Promise<{ envoye?: string; erreur?: string }> }) {
  const q = await searchParams;
  const [acc, settings] = await Promise.all([getAccount(), getSettings()]);
  const { data } = await (await supabaseServer()).from("plans").select("*").neq("price_label", "").order("position");
  const plans = (data ?? []) as Plan[];
  const paid = plans.filter((p) => p.id !== "free");
  return (
    <main className="page">
      <Link className="mut" href="/account">← Compte</Link>
      <h1>Abonnement</h1>
      {q.envoye && <p className="card okm" role="status">Demande envoyée. Votre formule sera activée après réception du paiement.</p>}
      {q.erreur && <p className="card err" role="alert">{q.erreur}</p>}
      {!acc ? <p className="err">Votre formule ne peut pas être affichée pour le moment. Réessayez dans un instant.</p> : (
        <div className="card">
          <strong>{acc.admin ? "Compte administrateur : sans limite" : `Votre formule : ${acc.plan.name}`}</strong>
          {acc.planUntil && <p className="mut">Active jusqu'au {date(acc.planUntil)}</p>}
          {!acc.admin && (
            <>
              <Meter label="Vidéos ce mois-ci" used={acc.used.renders} max={acc.plan.renders_month} />
              {acc.bonusRenders > 0 && <p className="mut">+ {acc.bonusRenders} vidéo(s) offerte(s)</p>}
              <Meter label="Demandes à l'IA aujourd'hui" used={acc.used.ai} max={acc.plan.ai_day} />
              {acc.plan.bg_month > 0 && <Meter label="Décors remplacés ce mois-ci" used={acc.used.bg} max={acc.plan.bg_month} />}
              <Meter label="Stockage (Mo)" used={acc.used.storageMb} max={acc.plan.storage_mb} />
            </>
          )}
          {acc.request?.status === "pending" && <p className="notice card">Demande en attente ({plans.find((p) => p.id === acc.request!.planId)?.name ?? "formule"}), envoyée le {date(acc.request.createdAt)}.</p>}
        </div>
      )}

      <h2 className="sec">Formules</h2>
      <div className="plans">
        {plans.map((p) => (
          <section key={p.id} className="card plan">
            <div className="row"><h3>{p.name}</h3><strong className="price">{p.price_label}</strong></div>
            <p className="mut">{p.description}</p>
            <ul>{includes(p).map((t) => <li key={t}>{t}</li>)}</ul>
          </section>
        ))}
      </div>

      {paid.length === 0 ? <p className="mut">Les formules payantes arrivent bientôt.</p> : (
        <form action={requestPlan} className="card">
          <h2 style={{ marginTop: 0 }}>S'abonner</h2>
          {settings.payment_info && <p className="pre">{settings.payment_info}</p>}
          <label htmlFor="plan">Formule</label>
          <select id="plan" name="plan" defaultValue={acc?.request?.status === "pending" ? acc.request.planId : paid[0].id}>
            {paid.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.price_label}</option>)}
          </select>
          <label htmlFor="contact">Numéro WhatsApp ou e-mail</label>
          <input id="contact" name="contact" required minLength={5} maxLength={120} placeholder="+229 …" />
          <label htmlFor="message">Message (facultatif)</label>
          <textarea id="message" name="message" maxLength={500} placeholder="Référence du paiement, question…" />
          <button className="btn wide">Envoyer ma demande</button>
        </form>
      )}
    </main>
  );
}
