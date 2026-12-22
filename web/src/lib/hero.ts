import { STUDIOS, openTo, type StudioId } from "./studios";

/** Une diapositive du carrousel d'accueil : une image fournie, toujours affichée en entier. */
export type HeroButton = { label: string; href: string };
export type HeroCard = {
  id: string; title: string; text: string;
  /** Image entière et sa version minuscule floutée (fond de la carte). */
  image: string; backdrop: string; width: number; height: number;
  primary: HeroButton & { available: boolean };
  secondary: HeroButton[];
};

export const HERO_MEDIA = { dir: "/hero", maxImageBytes: 300 * 1024, maxBackdropBytes: 4 * 1024 } as const;
export const AUTOPLAY_MS = 6000;
export const PROJECTS_ANCHOR = "#projets";

/** Studio visé par la diapositive ; « all » : présentation générale de la plateforme. */
type Slide = { file: string; studio: StudioId | "all"; title: string; text: string; size: readonly [number, number] };
const WIDE = [1280, 720] as const;

/** Ordre d'affichage = numéro du fichier dans web/public/hero/. */
export const SLIDES: readonly Slide[] = [
  { file: "01-demonstration", studio: "demo", title: "Studio Démonstration", text: "Présentez votre application en vidéo à partir de simples captures d'écran.", size: WIDE },
  { file: "02-createur-fond-vert", studio: "creator", title: "Votre vidéo, votre décor", text: "Changez l'arrière-plan de votre vidéo en gardant votre voix.", size: WIDE },
  { file: "03-donestudio-ordinateur", studio: "all", title: "Bienvenue sur DoneStudio-AI", text: "Six studios pour créer des vidéos professionnelles en quelques clics.", size: WIDE },
  { file: "04-donestudio-droite", studio: "demo", title: "Votre application en vidéo", text: "Importez vos captures, relisez le scénario, téléchargez votre vidéo.", size: WIDE },
  { file: "05-demo-telephone", studio: "demo", title: "Démo d'application", text: "Voix off, sous-titres et animations sont préparés pour vous.", size: WIDE },
  { file: "06-application-a-la-une", studio: "app_ad", title: "Publicité application", text: "Une vidéo courte avec une accroche forte et un appel à l'action.", size: WIDE },
  { file: "07-donestudio-montage", studio: "all", title: "Votre studio vidéo tout-en-un", text: "Créez, montez et partagez vos vidéos depuis votre téléphone.", size: WIDE },
  { file: "08-createur-micro", studio: "creator", title: "Studio Créateur", text: "Un décor professionnel derrière vous, avec votre voix d'origine.", size: WIDE },
  { file: "09-createur-video", studio: "creator", title: "Changez de décor", text: "Filmez-vous où vous voulez, puis choisissez votre arrière-plan.", size: WIDE },
  { file: "10-tablette-montage", studio: "product_ad", title: "Publicité produit", text: "Vos photos et vidéos de produit deviennent une publicité.", size: [573, 349] },
  { file: "11-anniversaire", studio: "birthday", title: "Joyeux anniversaire", text: "Photos, prénom et message en musique pour une belle surprise.", size: [588, 336] },
  { file: "12-clip-ecran-violet", studio: "music_clip", title: "Clip musical", text: "Un montage calé sur le rythme de votre musique.", size: [547, 365] },
  { file: "13-equipe-montage", studio: "all", title: "À vous de créer", text: "Choisissez un studio et lancez votre première vidéo.", size: [588, 330] },
];

function primaryFor(studio: Slide["studio"], isAdmin: boolean, open: readonly string[]): HeroCard["primary"] {
  if (studio === "all") return { label: "Voir les studios", href: "/studios", available: true };
  const s = STUDIOS.find((x) => x.id === studio)!;
  return openTo(s, isAdmin, open)
    ? { label: "Démarrer", href: `/projects/new?studio=${s.id}`, available: true }
    : { label: "Bientôt", href: `/studios#${s.id}`, available: false };
}

/** Les 13 diapositives : « Démarrer » si le studio est ouvert à cette personne, sinon « Bientôt ». */
export const cardsFor = (isAdmin: boolean, open: readonly string[] = []): HeroCard[] => SLIDES.map((s): HeroCard => ({
  id: s.file, title: s.title, text: s.text,
  image: `${HERO_MEDIA.dir}/${s.file}.webp`, backdrop: `${HERO_MEDIA.dir}/${s.file}-fond.webp`,
  width: s.size[0], height: s.size[1],
  primary: primaryFor(s.studio, isAdmin, open),
  secondary: [
    s.studio === "all" ? { label: "Nouveau projet", href: "/projects/new" } : { label: "En savoir plus", href: `/studios#${s.studio}` },
    { label: "Mes projets", href: PROJECTS_ANCHOR },
  ],
}));
export const DEFAULT_CARDS: HeroCard[] = cardsFor(false);

/** Diapositive suivante / précédente, avec retour au début. */
export const nextIndex = (i: number, n: number) => (n <= 0 ? 0 : (i + 1) % n);
export const prevIndex = (i: number, n: number) => (n <= 0 ? 0 : (i - 1 + n) % n);

/** Balayage du doigt : +1 (vers la gauche), -1 (vers la droite), 0 si le geste est trop court ou vertical. */
export const swipeDir = (dx: number, dy: number): 1 | -1 | 0 =>
  Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.2 ? 0 : dx < 0 ? 1 : -1;
