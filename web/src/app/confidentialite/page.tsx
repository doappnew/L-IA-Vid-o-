import { LegalPage } from "@/components/LegalPage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Politique de confidentialité · DoneStudio-AI" };

export default function Privacy() {
  return (
    <LegalPage title="Politique de confidentialité">
      {(_s, contact) => (
        <>
          <h2>Ce que nous enregistrons</h2>
          <ul>
            <li>votre adresse e-mail et votre mot de passe, chiffré et illisible pour nous ;</li>
            <li>si vous vous connectez avec Google : votre nom, votre adresse e-mail et votre photo de profil. Nous n'avons jamais accès à votre mot de passe Google ni à vos messages ;</li>
            <li>vos projets, vos fichiers importés, les voix et les vidéos produites ;</li>
            <li>le nombre de vidéos et de demandes à l'IA, pour appliquer les limites de votre formule ;</li>
            <li>le contact et le message que vous laissez dans une demande d'abonnement.</li>
          </ul>
          <p>Nous ne vendons pas vos données et nous n'affichons pas de publicité. Le site utilise seulement les cookies nécessaires à la connexion.</p>
          <h2>Pourquoi</h2>
          <p>Pour créer vos vidéos, gérer votre compte et votre formule, vous répondre et protéger le service contre les abus.</p>
          <h2>Les prestataires qui traitent vos données</h2>
          <ul>
            <li><strong>Supabase</strong> : comptes, base de données et fichiers ;</li>
            <li><strong>Render</strong> : hébergement du site ;</li>
            <li><strong>GitHub</strong> : production des vidéos sur des serveurs temporaires ;</li>
            <li><strong>Google (Gemini)</strong> : analyse des images, textes, voix et sous-titres. Selon le type d'accès utilisé, Google peut se servir des contenus envoyés pour améliorer ses produits, et des personnes peuvent en relire une partie ;</li>
            <li><strong>Replicate</strong> ou <strong>Bria</strong> : remplacement de décor, seulement dans le studio Vidéo créateur.</li>
          </ul>
          <p>Ces prestataires peuvent traiter les données hors de votre pays. N'importez pas de documents confidentiels ni d'informations sensibles.</p>
          <h2>Combien de temps</h2>
          <p>Vos projets et vos fichiers sont gardés jusqu'à ce que vous les supprimiez, avec le bouton « Supprimer ce projet ». Votre compte est gardé jusqu'à votre demande de suppression.</p>
          <h2>Vos droits</h2>
          <p>Vous pouvez demander à voir, corriger ou supprimer vos données, ou la suppression complète de votre compte : {contact}. Vous pouvez aussi saisir l'autorité de protection des données de votre pays.</p>
          <h2>Âge minimum</h2>
          <p>Le service est réservé aux personnes de 18 ans et plus.</p>
        </>
      )}
    </LegalPage>
  );
}
