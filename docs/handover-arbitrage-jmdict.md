# Reprise de l’arbitrage JMdict · 13 décembre 2026

## Ce qui tourne

Base de comparaison e229e41. Dans `src/tokenizer/cue.ts`, après la restauration des offsets et avant les composés du pack, `arbitrate` compare le chemin UniDic aux entrées JMdict couvrant une à six unités. Il conserve les composants, les retours visuels et les offsets UTF-16. La programmation dynamique maximise la somme des scores des intervalles disjoints. Une égalité au même départ laisse passer le token initial. La trace facultative de `arbitrate(tokens, trace)` expose les candidats, le score et les rejets de lecture ou de contexte.

`npm.cmd run expressions:update` régénère aussi `src/dictionary/jmdict-alternatives.json` (1 818 entrées, 570 ko). Le générateur compare des formes JMdict à UniDic et écarte les lectures et sens restreints. Il accepte aussi une archive locale en argument. La fiche choisie est attachée au token et prioritaire dans `lookupTokenDictionaryEntry`, indépendamment du pack. Aucun appel réseau supplémentaire. Les modalités sont annotées et ignorées par défaut pour le suivi lexical. Les prédicats déjà composés sont protégés, y compris sous flexion polie.

## Mesure locale

76 épisodes, 25 679 répliques. Les 394 zones sont alignées par identifiant, SHA-256 et positions UTF-16. Même bilan des regroupements pour les deux packs simulés.

- 0 → 161 sur 211 regroupements avec intervalle, tête, lecture et tête de fiche attendus. D 38/39, F 40/40, Q 36/37, A 36/37, L 11/34, K 0/2, N 0/22.
- 0 → 40/40 modalités annotées. Les variantes polies et orales gardent leur propre entrée. Seules 17 reprennent exactement la tête normalisée du CSV.
- Frontières préservées sur 60 séparations et 32 conservations. La seule demande de changement de fiche est résolue (すいません). Trois des quatre zones à élargir changent, dont une partiellement. Les 35 entités locales restent hors cible. Une des onze zones incertaines change.
- Sur les cibles M/D/F historiques, 241/245 intervalles finaux en exploration et 76/76 en réserve. La réserve a servi à diagnostiquer des erreurs, notamment どうしたの. Ces chiffres ne valident ni le sens ni les cartes.
- Courant modifie les frontières de 788 répliques, Complet de 783. Les deux changent 56 têtes à intervalle constant. Aucune frontière ajoutée. Recherches sans résultat avec Courant 6 849/80 720 → 6 815/80 257 et Complet 1 732/78 959 → 1 732/78 502.
- 3 508 correspondances de forme, 878 scores positifs, 871 choix. Temps Node de l’arbitre seul, médiane 0,030 ms et p95 0,105 ms. Aucun chronométrage navigateur.

## Prochain travail

Sur les 19 épisodes réservés, 129 répliques hors CSV changent avec Complet (106 Fullmetal, 23 KonoSuba). Relecture partielle uniquement. Vérifier les questions indirectes avec adverbe intercalé (なんだか … 分からない), les ambiguïtés de なんで et les sens des excuses. Les 11 fusions suspectes de どうした du premier essai ont motivé la protection des verbes fléchis devant un nom. Vérifier sur une série indépendante avant de modifier les poids. Le moteur repose encore sur des critères morphosyntaxiques manuels et un indice de gloss anglais pour la modalité. Il ne rouvre pas les groupes UniDic déjà formés et ne résout pas les noms propres. Ne pas recopier les filtres de l’étude.

Le kit privé est dans le dossier arbitre-2026-12-13 voisin du handover initial. Exécuter base.mjs sur e229e41 et measure.mjs sur la nouvelle version, avec les mêmes arguments que scan.mjs (sous-titres, cache JMdict, dossier du kit). Puis lancer python -X utf8 final.py dans ce dossier. Le script de mesure instrumente le retour de tokenizeCue via Vite. Vérifier cette injection si la fonction change. Ne pas versionner les JSONL ni les pistes.

Vérifications sur branche dédiée avec Vitest (534), TypeScript et Playwright (54). La fixture Chromium couvre la modalité cliquable. Re:ANIME réel, IndexedDB et Anki réel restent à vérifier.
