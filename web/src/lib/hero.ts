import { STUDIOS, openTo, type StudioId } from "./studios";

/** Carte plein écran du carrousel d'accueil (une par studio). */
export type HeroButton = { label: string; href: string };
export type HeroCard = {
  id: string; title: string; text: string;
  /** Vidéo de fond en boucle (muette) et image de repli. */
  video: string | null; poster: string | null;
  primary: HeroButton & { available: boolean };
  secondary: HeroButton[];
};

/** Fichiers de fond : web/public/hero/cards/{studio}.mp4 (< 3 Mo, 720p) et .webp (repli). */
export const HERO_MEDIA = { dir: "/hero/cards", width: 720, height: 1280, maxVideoBytes: 3 * 1024 * 1024, maxPosterBytes: 150 * 1024 } as const;
export const AUTOPLAY_MS = 6000;
export const PROJECTS_ANCHOR = "#projets";

const TITLES: Record<StudioId, { title: string; text: string }> = {
  demo: { title: "Démo d'application", text: "Vos captures d'écran deviennent une vidéo de présentation, avec voix off et sous-titres." },
  creator: { title: "Vidéo créateur", text: "Changez l'arrière-plan de votre vidéo en gardant votre voix d'origine." },
  product_ad: { title: "Publicité produit", text: "Des photos de votre produit, un scénario, une narration et des textes animés." },
  app_ad: { title: "Publicité application", text: "Une vidéo courte avec une accroche forte et un appel à l'action." },
  birthday: { title: "Anniversaire", text: "Photos, vidéos, prénom et message en musique pour une surprise réussie." },
  music_clip: { title: "Clip musical", text: "Un montage calé sur le rythme de votre musique." },
};

/** Une carte par studio (ordre de studios.ts) : « Démarrer » s'il est ouvert à cette personne, sinon « Bientôt ». */
export const cardsFor = (isAdmin: boolean): HeroCard[] => STUDIOS.map((s): HeroCard => {
  const available = openTo(s, isAdmin);
  return {
    id: s.id, ...TITLES[s.id],
    video: `${HERO_MEDIA.dir}/${s.id}.mp4`, poster: `${HERO_MEDIA.dir}/${s.id}.webp`,
    primary: available
      ? { label: "Démarrer", href: `/projects/new?studio=${s.id}`, available: true }
      : { label: "Bientôt", href: `/studios#${s.id}`, available: false },
    secondary: [
      { label: "En savoir plus", href: `/studios#${s.id}` },
      { label: "Mes projets", href: PROJECTS_ANCHOR },
    ],
  };
});
export const DEFAULT_CARDS: HeroCard[] = cardsFor(false);

/** Si l'utilisateur a une vidéo terminée, la carte « Vos dernières vidéos » passe en premier (fond : sa dernière vidéo). */
export function buildCards(videos: { id: string; url: string | null; name: string }[] = [], isAdmin = false): HeroCard[] {
  const ready = videos.filter((v): v is { id: string; url: string; name: string } => Boolean(v.url));
  const base = isAdmin ? cardsFor(true) : DEFAULT_CARDS;
  if (!ready.length) return base;
  return [{
    id: "videos", title: "Vos dernières vidéos",
    text: ready.length > 1 ? `${ready.length} vidéos prêtes à regarder et à partager.` : `« ${ready[0].name} » est prête à regarder et à partager.`,
    video: ready[0].url, poster: null,
    primary: { label: "Voir mes vidéos", href: "/videos", available: true },
    secondary: [{ label: "Nouveau projet", href: "/projects/new" }, { label: "Mes projets", href: PROJECTS_ANCHOR }],
  }, ...base];
}

/** Carte suivante / précédente, avec retour au début. */
export const nextIndex = (i: number, n: number) => (n <= 0 ? 0 : (i + 1) % n);
export const prevIndex = (i: number, n: number) => (n <= 0 ? 0 : (i - 1 + n) % n);
