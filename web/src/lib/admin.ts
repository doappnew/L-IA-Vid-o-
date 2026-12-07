// Administrateurs : liste lue côté serveur dans ADMIN_EMAILS (adresses séparées par des virgules).
// Jamais envoyée au navigateur : seul le résultat « admin ou non » est utilisé.
export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || "").split(/[,;\s]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
}
export function isAdmin(email: string | null | undefined): boolean {
  return Boolean(email) && adminEmails().includes(email!.trim().toLowerCase());
}

/** Utilisateur Supabase administrateur : adresse dans ADMIN_EMAILS ET adresse confirmée. */
export function isAdminUser(user: { email?: string | null; email_confirmed_at?: string | null } | null | undefined): boolean {
  return Boolean(user?.email_confirmed_at) && isAdmin(user?.email);
}
