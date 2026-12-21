---
name: statut-mot
description: Vérifier si SubJap devrait afficher un mot japonais comme connu ou ignoré à partir d’un mot, d’une phrase ou d’une capture. Utiliser aussi quand un acquis semble réapparaître ou que la couleur surprend.
---

# Vérifier un mot dans SubJap

Travailler en lecture seule. Ne déclencher ni synchronisation, ni marquage, ni automatisation du navigateur.

1. Relever la phrase, la forme affichée, la lecture et le sens visé. Pour une capture, distinguer le bouton « Connu » du statut coché. Si plusieurs sens changent le verdict et que le contexte manque, demander la phrase.
2. Identifier la clé et les variantes réellement consultées avec `tokenVocabularyKey`, `tokenStateLookupTerms` dans `src/vocabulary/identity.ts` et `VocabularyIndex` dans `src/vocabulary/index.ts`. Vérifier aussi la clé suivie de U+001F et de la lecture en hiragana. Comparer au sens en contexte. Une lecture commune ne suffit pas pour transférer un acquis.
3. Vérifier les clés concernées dans `wordStates` et `ankiWords` de l’IndexedDB SubJap du profil actif, si accessible. Relever statut, source et date. Pour une lecture hors navigateur, tenir compte du journal, des suppressions et des versions successives. Une ancienne valeur trouvée dans un fichier brut ne prouve pas l’état actuel.
4. Si AnkiConnect est disponible, chercher les variantes dans le champ `Mot` avec `findNotes`, puis vérifier `notesInfo` et les cartes pertinentes avec `cardsInfo`. Tenir compte du ruby HTML, des tags et des cartes de compréhension étudiées. Appliquer les critères de `anki:syncKnown` dans `src/background/service-worker.ts` et de `src/background/anki-known.ts`. Une note technique Migaku peut porter un statut. La seule présence d’une carte ou sa progression en production ne prouve pas l’acquisition.
5. Départager les décisions avec `chooseWordState` dans `src/vocabulary/decisions.ts` (manuel spécifique à la lecture en priorité, puis manuel le plus récent à portée égale, puis ignoré, connu, en apprentissage, inconnu pour les imports). Vérifier les règles par défaut et les héritages avec `effectiveWordState` dans `src/vocabulary/presentation.ts`. Une expression peut être blanche grâce à ses composants sans statut propre.

Répondre brièvement en français. Donner le statut enregistré, celui attendu dans la phrase et la preuve décisive. En cas d’écart, préciser si le problème vient de l’analyse, des graphies ou des sources. Signaler les données inaccessibles et distinguer un statut indéterminé d’un « inconnu » explicite. Ne pas déduire la maîtrise personnelle de la seule couleur.
