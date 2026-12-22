"use client";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { supabaseRecovery } from "@/lib/supabase/recovery";
import { RESET_PATH, RESET_SENT, serviceError } from "@/lib/auth-messages";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const { error } = await supabaseRecovery().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}${RESET_PATH}` });
    const problem = error && serviceError(error);
    if (problem) setError(problem); else setSent(true);
    setBusy(false);
  }

  return (
    <main className="wrap auth">
      <Image src="/logo-complet.png" alt="DoneStudio" width={140} height={140} className="auth-logo" priority />
      <h1>Mot de passe oublié</h1>
      {sent ? <div className="card"><p className="okm" role="status">{RESET_SENT}</p></div> : (
        <form onSubmit={submit} className="card">
          <p className="mut">Entrez votre adresse. Vous recevrez un lien pour choisir un nouveau mot de passe.</p>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn" disabled={busy}>{busy ? "Patientez…" : "Recevoir le lien"}</button>
          {error && <p className="err" role="alert">{error}</p>}
        </form>
      )}
      <p className="mut"><Link href="/login">Retour à la connexion</Link></p>
    </main>
  );
}
