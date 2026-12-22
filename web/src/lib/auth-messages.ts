/** Textes et règles de la connexion et du mot de passe oublié. */
type AuthErr = { code?: string; status?: number; message?: string };

export const RESET_PATH = "/reinitialiser";
export const MIN_PASSWORD = 8;
/** Même message que l'adresse existe ou non : on ne révèle pas qui a un compte. */
export const RESET_SENT = "Si un compte existe avec cette adresse, un e-mail vient d'être envoyé. Pensez à regarder dans les spams.";
export const LINK_INVALID = "Ce lien n'est plus valable. Demandez-en un nouveau.";

export function loginError(e: AuthErr): string {
  if (e.code === "invalid_credentials") return "E-mail ou mot de passe incorrect.";
  if (e.code === "email_not_confirmed") return "Confirmez d'abord votre adresse avec le lien reçu par e-mail.";
  return serviceError(e) ?? e.message ?? "Connexion impossible. Réessayez.";
}

/** Panne ou trop d'essais (jamais lié à l'existence d'un compte) ; null sinon. */
export function serviceError(e: AuthErr): string | null {
  if (e.status === 429) return "Trop de demandes. Patientez quelques minutes, puis réessayez.";
  if (!e.status || e.status === 502 || e.status === 503 || e.status === 504) return "Le service ne répond pas. Vérifiez votre connexion, puis réessayez.";
  return null;
}

export function passwordProblem(a: string, b: string): string | null {
  if (a.length < MIN_PASSWORD) return `Le mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`;
  return a === b ? null : "Les deux mots de passe sont différents.";
}

export function updateError(e: AuthErr): string {
  if (e.code === "same_password") return "Choisissez un mot de passe différent de l'ancien.";
  if (e.code === "weak_password") return "Ce mot de passe est trop facile à deviner. Choisissez-en un autre.";
  if (e.status === 401 || e.status === 403) return LINK_INVALID;
  return serviceError(e) ?? "Le mot de passe n'a pas été changé. Réessayez.";
}
