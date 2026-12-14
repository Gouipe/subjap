# 01 · Reconnaître les expressions complètes

[Retour au plan et au protocole commun](README.md) · Priorité proposée 1

[Résultats et comparaison avant/après du 14 décembre 2026](../benchmark-pedagogique.md#expressions-complètes--14-décembre-2026) · Cinq familles intégrées. Les tableaux détaillés sont privés. La question du nombre total d’expressions manquées reste ouverte.

## Question

Dans combien de répliques l’utilisateur doit-il cliquer sur plusieurs fragments pour comprendre une seule expression ? Commencer par achever l’étude de couverture interrompue. Le rejeu des deux packs et l’extraction de JMdict sont disponibles. **Il n’existe pas encore de décompte validé des expressions manquées sur les 26 027 répliques.**

## Cas de départ

| Candidat | Observation | Décision à examiner |
|---|---|---|
| どうでもいい | どうでも puis いい. JMdict 2083140 porte le sens d’indifférence. | La fiche longue explique-t-elle mieux la phrase ? |
| いくらなんでも | Un espace sépare parfois いくら de なんでも. Entrée 2056860. | Tester une pause visuelle et un vrai changement de locuteur séparément. |
| とは限らない | B01-65, と puis は puis 限らない. Entrée 2070730. | Comparer unité cliquable et annotation de négation partielle. |
| どうやら et それなのに | B01-86 et B01-232. Les entrées sont classées adverbe ou conjonction. | Vérifier les filtres de génération et le rejet en contexte. |
| なんでもない | F64-114, réponse évasive. Entrée 1188400. | Vérifier le sens de la fiche avant de recommander une fusion. |

Garder des témoins négatifs. Le corpus protège ことができる et どうしたの？. L’entrée 2272480 de どうした est déterminative. Sa présence ne justifie pas une fiche interrogative. Une fusion de よろしくお願いします doit aussi être évaluée avec les règles de statut des formules polies.

## Reprise technique

1. Vérifier le [protocole initial](../handover-arbitrage-jmdict.md). Le dossier privé `work/coverage/` contient `study.mjs`, `steps.jsonl`, `extract.py` et `dict.json`. Le script Node reprend deux fichiers historiques et les 348 répliques de la troisième série. Vérifier les chemins, la version de JMdict et l’injection Vite sur le retour de [tokenizeCue](../../src/tokenizer/cue.ts). Le rejeu initial vérifiait les intervalles des deux packs. Si le moteur a évolué, conserver les anciennes traces et créer une nouvelle référence.
2. Relier chaque trace au texte et aux sorties finales par série, épisode, identifiant et empreinte du texte. Dans `steps.jsonl`, `raw` est déjà la sortie de [groupTokens](../../src/tokenizer/group.ts), `g` la sortie arbitrée, `comp` les composés du pack Complet et `trace` les choix et rejets. Pour isoler un regroupement antérieur, tracer aussi la sortie brute UniDic.
3. Construire un index indépendant de JMdict complet. Inclure les locutions classées adverbe, conjonction ou adjectif. Conserver identifiant, graphies, lectures autorisées et restrictions de sens. L’extrait réduit suffit au repérage. Revenir à l’archive pour juger les sens restreints.
4. Chercher séparément les formes exactes, celles avec dernier prédicat ramené à sa base et celles interrompues par un espace ou un retour visuel. Garder les positions UTF-16 originales. Détecter aussi les formes qui commencent à l’intérieur d’un groupe existant. Ne pas appliquer la limite de six unités de l’arbitre au détecteur de référence.
5. Pour chaque intervalle, distinguer déjà couvert, fiche courte incluse, découpage intégral, chevauchement et lecture incompatible. Identifier la première étape bloquante dans [le générateur](../../scripts/update-expression-data.mjs), [l’arbitre](../../src/tokenizer/arbitration.ts), [les composés](../../src/dictionary/compound.ts) ou [les expressions verbales](../../src/dictionary/expression.ts). Un rejet volontaire peut être correct.
6. Dédupliquer les graphies d’une même occurrence et conserver les analyses concurrentes. Relire les familles fréquentes et un échantillon de cas rares avec le contexte voisin. Classer le bénéfice attendu en fusion, annotation, maintien ou indécidable. Distinguer une correspondance brute d’une erreur validée.

## Préserver les statuts lors d’une fusion

Viser zéro perte de statut « connu » ou « ignoré » pour une même unité lexicale. Comparer les clés consultées avant et après, y compris celles des bases intermédiaires comme お願い dans お願いします. Signaler les expressions qui redeviennent candidates au mining. Si la fusion introduit un sens nouveau, évaluer la formule entière séparément, même lorsque tous ses composants sont connus.

## Résultat attendu

Livrer un tableau privé par occurrence et un bilan par famille, série, pack et cause. Préciser les dénominateurs, les chevauchements et ce qui n’a pas été relu. Classer les familles par gain pédagogique observé et risque de faux positifs. Pour la première famille, proposer une expérience isolée avec exemples favorables et contre-exemples pour le [benchmark](04-benchmark-pedagogique.md). Décider ensuite si une évolution de l’arbitrage est justifiée.
