---
name: debug-netflix-live
description: Diagnostiquer à la demande un problème SubJap dans l’onglet Netflix en lecture (synchronisation, langues, overlay, changement d’épisode, raccourcis Q/S/D).
---

# Observer Netflix avec SubJap

Utiliser Chrome uniquement pour un diagnostic en direct explicitement demandé. Lire les consignes de la compétence de contrôle de l’ordinateur disponible. Avec Codex, repérer l’onglet par `cua.getState()`, puis sélectionner l’onglet existant par `cua.getTab` selon les outils disponibles. Si l’accès manque, demander seulement l’action nécessaire. Ne pas ouvrir un deuxième lecteur.

## Conserver le scénario

- Avant toute action, relever épisode, position, état de lecture, pistes et symptôme. Préserver l’onglet défaillant. Un rechargement efface les indices et nécessite l’accord de l’utilisateur.
- Distinguer chargement direct, enchaînement automatique et déplacement dans la vidéo. Un changement d’épisode sans rechargement peut conserver la même session du lecteur. Suivre l’épisode, pas seulement la session.
- Observer d’abord, puis reproduire l’action exacte. Pour Q/S/D, relever la réplique visible, la cible attendue et la position obtenue. Après une mesure avec déplacement, revenir à la position initiale et laisser en pause, sauf consigne contraire.

## Localiser le décalage

Comparer les instants d’apparition de plusieurs répliques au début et à la fin. Pour chaque paire, calculer le temps natif moins le temps SubJap. Une valeur positive indique que SubJap apparaît en avance. Distinguer un écart constant d’une dérive progressive. Ne pas confondre synchronisation des deux affichages et synchronisation avec la voix.

Selon les capacités documentées de l’outil, inspecter le rendu accessible. La ligne japonaise utilise `.subjap-cue-line`, les mots `.subjap-token`, la traduction `.subjap-translation-line`. Netflix recrée parfois `.player-timedtext-text-container` après un déplacement. Le rechercher à nouveau. Si le texte natif masqué est accessible, lire son contenu textuel même si le rendu est vide.

## Examiner les indices techniques disponibles

- Croiser `src/adapters/netflix.ts`, `src/netflix-bridge.ts` et `docs/subtitle-timeline.md`. Le script de contenu s’exécute dans un monde isolé. Utiliser les traces accessibles ou fournies, sans supposer que le navigateur autorise l’injection JavaScript ou l’accès au lecteur interne.
- Dans une trace, rapprocher les messages `source: "subjap"` de type `subjap:netflix-*` de l’épisode, de la piste active, des langues disponibles et des lignes visibles. Suivre demande de piste, réponse, sélection puis rendu. Une console vide ne prouve pas l’absence de messages. Un changement de page réinitialise les observateurs.
- Pour une piste locale fournie, vérifier langue, durée, nombre de répliques et éventuelle bande-annonce. Pour TTML, diviser les ticks par le `tickRate` déclaré, souvent 10 000 000. Distinguer la position vidéo en secondes des commandes du lecteur en millisecondes. Voir `src/subtitles/parse.ts`.
- Ne jamais exposer les URL signées, les cookies ni les pistes complètes. Si une mesure est inaccessible, préciser la limite. Après reconstruction autorisée, recharger l’extension puis l’onglet si le scénario peut être abandonné. Distinguer constat en direct, hypothèse et reproduction sur fixture.
