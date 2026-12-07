# DemoStudio AI — Phase 1 (fondations)

## Réalisé
- Schéma du storyboard (Zod) : `src/schemas/storyboard.ts` — source unique de vérité, avec vérification de durée.
- Composition Remotion : cadre de smartphone, zoom, mise en évidence, titres animés, transitions fade/slide.
- Rendu MP4 1080p / 30 fps / H.264 : `npm run render:test` -> `out/test.mp4`.
- Contrôle qualité (ffprobe) : `npm run check`.

## À développer (phases suivantes)
2. Interface Next.js + comptes + projets (Supabase)
3. Import et validation des fichiers
4. Agents IA (analyse d'images, scénario) via API Claude
5. Voix off (ElevenLabs) + sous-titres synchronisés
6. Intro/outro, musique, mixage audio (FFmpeg)
7. Prévisualisation (Remotion Player) + modifications
8. File de rendu en arrière-plan, export, tests

## Limite connue
Les zones de mise en évidence sont en fractions du cadre; à calibrer sur les dimensions réelles de l'image en Phase 3.

---
# Phase 2 — Interface et comptes (réalisé)
- Base Supabase : tables `projects`, `assets`, `storyboards`, `renders`, sécurité par ligne (chaque utilisateur ne voit que ses données), bucket privé `media`.
- App Next.js (`web/`) : accueil, inscription/connexion, tableau de bord, création de projet (nom, description, objectif, prompt, durée 30/60/90 s, langue, style), page projet.
- Pages privées protégées (`web/src/proxy.ts`). Clé publique uniquement côté navigateur; aucune clé secrète.
- Lancer en local : `cd web && npm install && npm run dev`.

## Reste à faire
Phase 3 : import des fichiers, validation, analyse IA. Puis phases 4 à 8.
Non testé ici : connexion réelle à Supabase (réseau bloqué depuis cet environnement).

---
# Phase 3 — Import et analyse (réalisé)
- Import vers le stockage privé Supabase : PNG, JPG, MP4, MP3, WAV, PDF. Contrôle du format réel (signature du fichier), de la taille et du nom. Liste, suppression, réorganisation, option « logo ».
- Agent Analyste (Gemini, côté serveur) : `web/src/lib/gemini.ts`. Sortie JSON structurée et validée (zod) : écran, textes visibles, éléments avec position, fonctionnalités, ambiguïtés. Consigne explicite de ne rien inventer.
- Sans `GEMINI_API_KEY` : bouton désactivé et message clair, aucun faux résultat.
- Tests : `cd web && npm test` (faux serveur Gemini, 10 contrôles).

## Configuration
Dans `web/.env.local` (ou variables d'environnement de l'hébergeur) : `GEMINI_API_KEY=...` (clé Google AI Studio). `GEMINI_MODEL` est modifiable (défaut `gemini-2.5-flash`).

## Reste à faire
- Analyse des vidéos (extraction d'images avec FFmpeg sur le serveur de rendu) et des PDF.
- Non testé en réel : appel à la vraie API Gemini et connexion Supabase (réseau bloqué ici).
- Phase 4 : agent Scénariste et storyboard.

---
# Phase 4 — Agent Scénariste et storyboard modifiable (réalisé)
- Agent Scénariste (Gemini, côté serveur) : `web/src/lib/scenarist.ts`. Il reçoit la fiche du projet, la demande de l'utilisateur et l'analyse de chaque capture, et renvoie un JSON structuré.
- Garde-fous contre les inventions (`buildStoryboard`) :
  - l'IA désigne les écrans et les éléments par leur numéro ; un écran ou un élément inexistant est retiré avec une remarque ;
  - les zones de mise en évidence sont toujours recopiées depuis l'analyse, jamais écrites par l'IA ;
  - une fonctionnalité absente de l'analyse de l'écran est retirée et signalée ;
  - si la demande réclame quelque chose d'absent des captures, l'IA doit le signaler dans « remarques » ;
  - durée ajustée pour ne jamais dépasser la durée demandée (2 à 20 s par scène).
- Format du storyboard : `web/src/lib/storyboard.ts` (table `storyboards`, colonne `content`, une nouvelle version à chaque génération). `toRenderStoryboard` le convertit au format du moteur Remotion (`src/schemas/storyboard.ts`).
- Éditeur (`web/src/components/StoryboardEditor.tsx`) : par scène, écran, durée, titre, sous-titre, texte de voix off, mise en évidence (choix parmi les éléments détectés), animation, transition, fonctionnalités ; ajout, suppression, réordonnancement, enregistrement, validation. Le serveur revérifie tout à l'enregistrement (`PUT /api/projects/[id]/storyboard`).
- Page d'accueil : état de la configuration (Supabase, Gemini) sans jamais afficher de clé.
- Tests : `cd web && npm test` (40 contrôles, faux serveur Gemini).

## Déploiement
Render, service `demostudio-ai` (Francfort) : https://demostudio-ai.onrender.com
Build `cd web && npm install && npm run build`, start `cd web && npm start`.
Variables : `NODE_VERSION=22`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `GEMINI_API_KEY` (secrète), `GEMINI_MODEL=gemini-2.5-flash`.

## Limites connues
- Le texte libre de la voix off ne peut pas être vérifié mot à mot : il est guidé par la consigne et reste modifiable par l'utilisateur.
- Seules les captures (PNG/JPG) analysées servent au storyboard ; vidéos et PDF : phase ultérieure.

## Reste à faire
Phase 5 : voix off (ElevenLabs) et sous-titres synchronisés. Puis phases 6 à 8.
