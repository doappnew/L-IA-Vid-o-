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
