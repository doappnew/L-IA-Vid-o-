"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";

/** Demande d'abonnement : l'administrateur active la formule après réception du paiement. */
export async function requestPlan(f: FormData) {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc("request_subscription", {
    p_plan: String(f.get("plan") ?? ""), p_contact: String(f.get("contact") ?? ""), p_message: String(f.get("message") ?? ""),
  });
  const problem = error ? "Demande impossible pour le moment. Réessayez." : (data as string | null);
  redirect(problem ? `/abonnement?erreur=${encodeURIComponent(problem)}` : "/abonnement?envoye=1");
}
