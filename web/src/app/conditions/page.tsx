import Link from "next/link";
import { LegalPage } from "@/components/LegalPage";

export const dynamic = "force-dynamic";
export const metadata = { title: "Conditions d'utilisation · DoneStudio-AI" };

export default function Terms() {
  return (
    <LegalPage title="Conditions d'utilisation">
      {(s, contact) => (
        <>
          <p>DoneStudio-AI{s.publisher && `, édité par ${s.publisher},`} permet de créer des vidéos à partir de vos images, vidéos et textes, avec l'aide d'une intelligence artificielle. En créant un compte, vous acceptez ces conditions.</p>
          <h2>Votre compte</h2>
          <p>Vous devez avoir 18 ans ou plus. Vous êtes responsable de votre mot de passe et de ce qui est fait avec votre compte.</p>
          <h2>Vos contenus</h2>
          <p>Vos fichiers et vos vidéos restent à vous. Vous nous autorisez seulement à les traiter pour produire vos vidéos. Vous garantissez que vous avez les droits sur les images, les musiques, les marques et les voix importées, et l'accord des personnes visibles.</p>
          <h2>Ce qui est interdit</h2>
          <ul>
            <li>les contenus illégaux, haineux, violents, sexuels ou trompeurs ;</li>
            <li>l'usage de l'image ou de la voix d'une personne sans son accord ;</li>
            <li>le contournement des limites ou de la sécurité du service.</li>
          </ul>
          <h2>Intelligence artificielle</h2>
          <p>Les textes, les voix et les montages proposés peuvent contenir des erreurs. Relisez votre vidéo avant de la publier : vous êtes responsable de sa diffusion.</p>
          <h2>Formules et paiement</h2>
          <p>Chaque formule a des limites, affichées dans la page Abonnement. Une formule payante est activée après réception du paiement, pour la durée choisie. Elle n'est pas renouvelée automatiquement : à la fin, votre compte repasse à la formule Découverte. Une vidéo dont la production échoue n'est pas comptée. Pour une question ou une réclamation sur un paiement : {contact}.</p>
          <h2>Disponibilité</h2>
          <p>Le service dépend de prestataires extérieurs et peut être interrompu. Gardez une copie de vos fichiers et téléchargez vos vidéos.</p>
          <h2>Suspension</h2>
          <p>Un compte qui ne respecte pas ces conditions peut être suspendu, avec l'indication du motif. Vous pouvez arrêter d'utiliser le service et demander la suppression de votre compte à tout moment.</p>
          <h2>Données personnelles</h2>
          <p>Voir la <Link href="/confidentialite">politique de confidentialité</Link>.</p>
        </>
      )}
    </LegalPage>
  );
}
