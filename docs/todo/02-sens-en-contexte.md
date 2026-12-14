# 02 · Choisir le sens en contexte

[Retour au plan et au protocole commun](README.md) · Priorité proposée 2

## Question

Lorsque la bonne unité ouvre la bonne entrée JMdict, peut-on aider à repérer l’acception pertinente sans cacher les autres ? Évaluer d’abord un classement local, indépendant du réseau et de toute génération de texte.

## Point de départ

[La recherche de fiche](../../src/dictionary/token-lookup.ts) privilégie l’entrée attachée au token. [La popover](../../src/overlay/popover.ts) affiche les sens de la fiche. [Le script de contenu](../../src/content/index.ts) transmet aussi des listes de sens au [mining](../../src/mining/modal.ts). Tracer séparément ces chemins avant toute modification. Vérifier la disponibilité des indices dans [la conversion JMdict](../../src/dictionary/jmdict.ts) et le jeu réduit de l’arbitre.

Trois diagnostics changent la solution. Une mauvaise frontière relève du [chantier 01](01-expressions-completes.md). Une mauvaise entrée nécessite de revoir la recherche lexicale. Seule une bonne entrée contenant le sens attendu permet de tester un reclassement.

## Échantillon initial à annoter

| Exemple ou repère | Sens à vérifier | Indice et piège |
|---|---|---|
| なんでも食べる | De tout | Portée sur un objet indéfini. |
| K04-52 et K08-355, なんでも en tête | On raconte que… | La suite contient らしくってさ ou そうよ. Mesurer ce qui est déductible avant cette suite. |
| F32-131, なんで知ってる | Comment le sais-tu ? | La réponse cite la source. Une demande de justification reste possible ailleurs. |
| F36-313, なんで来た | Pourquoi es-tu venue ? | Comparer avec un contexte de transport. |
| K08-151, ごちそうさま | Ironie | Accepter « aucun sens satisfaisant » si la fiche ne rend pas la métaphore. |
| F44-207, なんだかよく分からん | Question indirecte probable | Tester d’abord 何｜だ｜か. Réordonner la fiche adverbiale ne répare pas une mauvaise analyse. |
| F08-366, なんでえ | Indécidable sans prosodie | Conserver ce cas dans les abstentions. |

## Expérience proposée

1. Annoter la forme, la tête, la version de JMdict, l’ensemble des sens recevables et les indices utilisés. Conserver un identifiant de sens lié à la version et un court repère sémantique. Un numéro d’affichage seul devient fragile quand des sens sont filtrés.
2. Comparer l’ordre actuel à un classement utilisant les indices morphosyntaxiques, la négation, les particules et le prédicat. Séparer phrase courante, contexte précédent et contexte futur. Une solution qui dépend de la réplique suivante doit être évaluée séparément de l’affichage immédiat.
3. En cas d’ambiguïté, garder l’ordre initial. Comparer le premier sens affiché, le nombre de nouveaux bons choix, les bons choix dégradés, la couverture et les abstentions. Ventiler par famille et tester des phrases minimales où un indice change le sens.
4. Si l’expérience est convaincante, proposer une indication réversible par occurrence. Conserver la fiche partagée intacte. Tester deux occurrences de la même entrée avec des sens opposés, affichées successivement puis dans une même phrase.

## Préserver les statuts lors du choix du sens

Un changement de sens mis en avant ne devrait jamais faire perdre le statut « connu » ou « ignoré » du mot. Tester les deux statuts avec la même entrée dans deux contextes différents, puis inverser leur ordre de lecture. Vérifier aussi qu’un homophone distinct ne récupère pas le statut par le cache.

## Critères de décision

Fournir les erreurs avant et après sur un lot indépendant, avec exemples de confiance excessive. Vérifier que les sens alternatifs restent consultables, que la sélection manuelle reste prioritaire et que le contenu envoyé à Anki ne change pas implicitement. Aucun effet attendu sur la clé, la fréquence, le statut ou la segmentation. Mesurer le coût par réplique. Avant une évolution visuelle, lire [PRODUCT](../../PRODUCT.md), [DESIGN](../../DESIGN.md) et [le contrat des cartes](../anki-card-formatting.md).
