/** Message clair quand la base refuse un envoi de fichier (espace plein ou compte suspendu). */
export const uploadError = (message: string) =>
  /row-level security/i.test(message) ? "espace de stockage plein. Supprimez d'anciens fichiers ou changez de formule (Compte › Abonnement)." : message;
