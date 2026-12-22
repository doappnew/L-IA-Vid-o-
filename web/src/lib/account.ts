import { cache } from "react";
import { NextResponse } from "next/server";
import { supabaseServer } from "./supabase/server";
import type { StudioId } from "./studios";

export type Plan = { id: string; name: string; price_label: string; description: string; renders_month: number; ai_day: number; bg_month: number; storage_mb: number; position: number };
export type Account = {
  admin: boolean; blocked: boolean; blockedReason: string; plan: Plan; planUntil: string | null; bonusRenders: number;
  used: { renders: number; ai: number; bg: number; storageMb: number }; openStudios: StudioId[];
  request: { planId: string; status: "pending" | "approved" | "refused"; createdAt: string } | null;
};
export type Settings = Record<"publisher" | "contact_email" | "contact_phone" | "country" | "payment_info", string>;

type SB = Awaited<ReturnType<typeof supabaseServer>>;

/** Compte de la personne connectée (formule, limites, suspension) ; null si la base ne répond pas : rien n'est alors ouvert. */
export const getAccount = cache(async (): Promise<Account | null> => {
  const { data } = await (await supabaseServer()).rpc("my_account");
  return (data as Account | null) ?? null;
});

/** Informations publiques du site, remplies par l'administrateur. */
export const getSettings = cache(async (): Promise<Settings> => {
  const { data } = await (await supabaseServer()).from("site_settings").select("key,value");
  return { publisher: "", contact_email: "", contact_phone: "", country: "", payment_info: "", ...Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) };
});

/** Compte une demande à l'IA (ou un remplacement de décor). La base décide ; renvoie la réponse d'erreur si c'est refusé. */
export async function takeQuota(sb: SB, action: "ai" | "bg", projectId: string): Promise<NextResponse | null> {
  const { data, error } = await sb.rpc("use_quota", { p_action: action, p_project: projectId });
  if (error) return NextResponse.json({ error: "Vérification de votre formule impossible. Réessayez dans un instant." }, { status: 503 });
  return data ? NextResponse.json({ error: data as string }, { status: 402 }) : null;
}
