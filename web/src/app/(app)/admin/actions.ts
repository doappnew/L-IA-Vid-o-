"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { isAdminUser } from "@/lib/admin";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const int = (f: FormData, k: string) => { const v = text(f, k); return /^\d{1,7}$/.test(v) ? Number(v) : null; };

/** Appelle une fonction réservée. Double contrôle : ADMIN_EMAILS ici, table private.admins dans la base. */
async function run(view: string, fn: string, args: Record<string, unknown>, extra = "") {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!isAdminUser(data.user)) redirect("/dashboard");
  const { error } = await sb.rpc(fn, args);
  redirect(`/admin?vue=${view}${extra}&${error ? `erreur=${encodeURIComponent(error.message.slice(0, 200))}` : "ok=1"}`);
}

export async function setPlan(f: FormData) {
  const q = text(f, "q");
  await run("comptes", "admin_set_account", { p_user: text(f, "user"), p_plan: text(f, "plan"), p_months: int(f, "months"), p_bonus: null, p_blocked: null, p_reason: null }, q && `&q=${encodeURIComponent(q)}`);
}
export async function setBonus(f: FormData) {
  await run("comptes", "admin_set_account", { p_user: text(f, "user"), p_plan: null, p_months: null, p_bonus: int(f, "bonus"), p_blocked: null, p_reason: null });
}
export async function setBlocked(f: FormData) {
  await run("comptes", "admin_set_account", { p_user: text(f, "user"), p_plan: null, p_months: null, p_bonus: null, p_blocked: text(f, "blocked") === "1", p_reason: text(f, "reason") });
}
export async function decideRequest(f: FormData) {
  await run("demandes", "admin_decide_request", { p_id: text(f, "id"), p_approve: text(f, "decision") === "oui", p_months: int(f, "months") });
}
export async function savePlan(f: FormData) {
  await run("formules", "admin_save_plan", { p_id: text(f, "id"), p_name: text(f, "name"), p_price: text(f, "price"), p_description: text(f, "description"),
    p_renders: int(f, "renders"), p_ai: int(f, "ai"), p_bg: int(f, "bg"), p_storage: int(f, "storage") });
}
export async function setStudio(f: FormData) {
  await run("studios", "admin_set_studio", { p_studio: text(f, "studio"), p_open: text(f, "open") === "1" });
}
export async function saveSettings(f: FormData) {
  await run("infos", "admin_save_settings", { p_values: Object.fromEntries(["publisher", "contact_email", "contact_phone", "country", "payment_info"].map((k) => [k, text(f, k)])) });
}
