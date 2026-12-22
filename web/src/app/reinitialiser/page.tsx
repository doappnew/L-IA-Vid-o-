"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseRecovery } from "@/lib/supabase/recovery";
import { LINK_INVALID, MIN_PASSWORD, passwordProblem, updateError } from "@/lib/auth-messages";

export default function ResetPassword() {
  const client = useRef<SupabaseClient | null>(null);
  const [state, setState] = useState<"check" | "ready" | "invalid" | "done">("check");
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Le lien de l'e-mail ouvre une session de récupération, gardée en mémoire seulement.
  useEffect(() => {
    if (client.current) return;
    const sb = (client.current = supabaseRecovery());
    sb.auth.getSession().then(({ data }) => {
      setState(data.session ? "ready" : "invalid");
      window.history.replaceState(null, "", window.location.pathname);
    });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(a, b);
    if (problem) { setError(problem); return; }
    setBusy(true); setError("");
    const auth = client.current!.auth;
    const { error } = await auth.updateUser({ password: a });
    if (error) setError(updateError(error));
    else { await auth.signOut({ scope: "global" }); setState("done"); }
    setBusy(false);
  }

  return (
    <main className="wrap auth">
      <Image src="/logo-complet.png" alt="DoneStudio" width={140} height={140} className="auth-logo" priority />
      <h1>Nouveau mot de passe</h1>
      {state === "check" && <p className="mut" role="status">Vérification du lien…</p>}
      {state === "invalid" && <div className="card"><p className="err">{LINK_INVALID}</p><p><Link href="/mot-de-passe-oublie">Demander un nouveau lien</Link></p></div>}
      {state === "done" && <div className="card"><p className="okm" role="status">Votre mot de passe est changé.</p><p><Link className="btn" href="/login">Se connecter</Link></p></div>}
      {state === "ready" && (
        <form onSubmit={submit} className="card">
          <label htmlFor="a">Nouveau mot de passe ({MIN_PASSWORD} caractères minimum)</label>
          <input id="a" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" value={a} onChange={(e) => setA(e.target.value)} />
          <label htmlFor="b">Répétez le mot de passe</label>
          <input id="b" type="password" required minLength={MIN_PASSWORD} autoComplete="new-password" value={b} onChange={(e) => setB(e.target.value)} />
          <button className="btn" disabled={busy}>{busy ? "Patientez…" : "Changer mon mot de passe"}</button>
          {error && <p className="err" role="alert">{error}</p>}
        </form>
      )}
    </main>
  );
}
