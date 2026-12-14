# SubJap · Quatre chantiers lexicaux

Passation du 13 décembre 2026. Ces fiches proposent des études et des critères de décision. Aucune modification du moteur n’est prévue dans cette passation.

| Priorité proposée | Fiche | Première décision à prendre |
|---|---|---|
| 1 | [Expressions complètes](01-expressions-completes.md) | Quelles familles méritent une unité cliquable plus longue ? |
| 2 | [Sens en contexte](02-sens-en-contexte.md) | Quand peut-on privilégier un sens sans induire en erreur ? |
| 3 | [Formes orales](03-formes-orales.md) | Quelles contractions perdent réellement leur tête ou leur fonction ? |
| Transversal | [Benchmark pédagogique](04-benchmark-pedagogique.md) | Comment détecter un gain de découpage qui dégrade le suivi ou la carte ? |

Commencer par la fiche 01 et constituer en parallèle les premiers cas de la fiche 04. Les fiches 02 et 03 peuvent ensuite réutiliser les mêmes annotations.

## Préserver les statuts connus et ignorés

**L’objectif de toute refonte est de conserver les statuts « connu » et « ignoré » pour un même mot**, qu’ils aient été importés ou choisis manuellement. Un changement de découpage, de graphie ou de clé ne devrait pas obliger à marquer le mot de nouveau. Vérifier le statut effectivement retrouvé et le rendu avant et après. Signaler clairement toute exception avant livraison, avec son impact et un exemple. En cas de doute sur le sens, éviter de transmettre le statut à un homophone ou à une expression distincte.

## État à vérifier avant toute reprise

- Lire [les règles du dépôt](../../AGENTS.md), [l’architecture](../architecture.md), [la tokenisation](../tokenization.md) et [les tests](../testing.md). Lancer `git status -sb`, `git log -3 --oneline` et examiner les différences utiles.
- Au relevé, `master` pointe sur `123bc9b`. L’arbitrage vient de `24982bf`, la base antérieure de `e229e41`. Le correctif de graphies de `123bc9b` reconnaît les formes affichées non ambiguës. La lecture commune à deux mots ne suffit pas pour partager un état.
- Des travaux locaux d’un autre agent portent notamment sur les formules polies, les honorifiques, les fréquences et les clés de かかる. Vérifier [les règles de politesse](../../src/core/polite-formulas.ts) et [les identités lexicales](../../src/core/types.ts) dans la copie de travail. Au relevé, certains fichiers sont non suivis. Une branche créée depuis le seul commit ne reprend pas ces changements. Préserver le travail local et noter la version réellement mesurée.
- Travailler d’abord hors production. Garder les pistes, répliques, traces et données personnelles hors Git. Pour les tests de statut, préférer des états fictifs. Ne pas écrire dans IndexedDB ou Anki pour mesurer un résultat.

## Mesures déjà disponibles

Le [handover de l’arbitre](../handover-arbitrage-jmdict.md) décrit le protocole initial. Sa section « Prochain travail » a avancé depuis.

- 25 679 répliques sur 76 épisodes de deux séries. Parmi les 129 répliques modifiées hors annotations dans l’ancienne réserve, la relecture a donné 113 améliorations, 14 cas acceptables, une régression probable et une incertitude. Ce bilan porte sur les changements observés, il ne mesure pas les expressions manquées.
- Sur 348 répliques supplémentaires de Black Clover, 13 changements ont donné 12 améliorations et un cas acceptable. Sept changements concernent なんで. Les 116 dernières répliques admissibles de cet épisode restent réservées, hors des **26 027** répliques de travail.
- La première réserve a servi au diagnostic. Pour conclure à une généralisation, prévoir une autre série japonaise et figer les critères avant de l’examiner.
- Deux audits distincts ont porté sur 269 occurrences avec une graphie déjà enregistrée puis sur 258 fusions dont les composants étaient couverts. Les 45 héritages proposés dans la seconde étude étaient une simulation. Rejouer les tests sur la version locale avant de les présenter comme un résultat actuel.

## Retrouver les pièces privées sur le poste

Dans les sessions Codex du 13 décembre 2026, chercher le dossier contenant `outputs/audit-jmdict.csv`. Il contient aussi `phase-2-black-clover.md`, `audit-conservation-subjap.md`, `etude-heritage.md` et `heritage-258.csv`. Dans la même session, `work/coverage/` contient le rejeu instrumenté et `work/p2/` les traces de Black Clover. Le kit initial se trouve dans une autre session sous `outputs/arbitre-2026-12-13/`. Les fichiers temporaires peuvent disparaître. Les chemins de reprise et les résultats attendus sont détaillés dans chaque fiche.

## Éviter de casser l’extension installée

Le test [dev-server.test.ts](../../scripts/dev-server.test.ts) lance Vite. Les tests navigateur lancent aussi un serveur. Ils peuvent remplacer les fichiers de production de `dist/`. Utiliser une copie de travail isolée pour les essais. Sur le dépôt chargé par Chrome, terminer les tests et arrêter les serveurs de test **avant** de lancer `npm.cmd run build` seul. Vérifier que `dist/service-worker-loader.js` importe un fichier local présent sous `assets/` et ne pointe plus vers `localhost:4173`. Recharger ensuite l’extension et l’onglet de test si une validation réelle est prévue.
