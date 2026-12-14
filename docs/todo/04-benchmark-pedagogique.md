# 04 · Mesurer la qualité pédagogique de bout en bout

[Retour au plan et au protocole commun](README.md) · Chantier transversal à lancer dès la prochaine étude

## Objectif

Pouvoir dire ce que gagne ou perd l’utilisateur lorsqu’on modifie le découpage. Une expression mieux reconnue peut devenir bleue malgré un état connu, ouvrir la mauvaise définition ou produire une carte inadéquate. Le [benchmark UniDic existant](../benchmark-unidic.md) fournit la base morphologique. Le compléter par des résultats observables dans SubJap.

## Première livraison proposée

Créer un petit corpus synthétique versionnable et un exécuteur local reproductible. Commencer par une douzaine de cas contrastés avant d’élargir aux données privées. Conserver séparément les attentes annotées et les sorties du moteur. Établir la référence sur l’état de travail réellement utilisé, avec commit, différences locales pertinentes, version de JMdict, version UniDic, pack et options.

| Axe | Attente à enregistrer | Mesure |
|---|---|---|
| Clic | Intervalle UTF-16, surface, composants et alternatives acceptées | Frontières exactes, fusions abusives, fragments manqués |
| Fiche | Tête, lecture en contexte et de base, sens recevables | Bonne entrée, premier sens adéquat, abstention |
| Suivi | États fictifs par clé, provenance, présence Anki, statut dérivé et couleur de la phrase | Pertes de statut, héritages injustifiés, confusion d’homophones |
| Fréquence | Terme recherché, rangs Anime et Conversation ou absence, seuils et autres mots de la phrase | Mauvaise identité, mauvais rang, faux candidat au mining |
| Carte | Mot cible, lecture, phrase surlignée, définition retenue, comportement des modalités | Écarts sur une carte simulée, sans envoi externe |

Utiliser les champs « sans objet », « non évalué » et « incertain » séparément. Une absence de rang peut être correcte. Le blanc ne distingue pas un mot connu d’un mot ignoré. Tester le statut résolu et ses effets sur le compteur en plus du rendu.

## Cas de départ à synthétiser

- **Graphies.** もしかして avec un import connu en kana, ごめんなさい ignoré, なんで ambigu. Contrôler une décision manuelle contraire et un retrait de statut sur une base fictive.
- **Formules.** お願いします avec お願い ignoré manuellement, puis よろしくお願いします dans la même session. Tester un saut visuel, une base contradictoire et une carte existante. Vérifier les règles locales avant de figer les attentes.
- **Identités.** Comparer durée, enjeu et pont avec かかる, 懸かる et 架かる. Inverser l’ordre de visite des phrases pour révéler les contaminations du cache. Ne pas traiter une forme en kana déclarée inconnue comme automatiquement connue.
- **Sens.** Comparer なんでも de libre choix et d’ouï-dire, puis une question indirecte avec et sans adverbe intercalé.
- **Frontières et oral.** Comparer どうでもいい à une composition libre, une négation familière à sa forme standard, ちゃった à ちゃだめ, et une modalité traversant une ligne. Ajouter une annotation entre parenthèses et un caractère hors du plan multilingue de base avant la cible pour contrôler les décalages UTF-16.

## Protocole avant et après

1. Rejouer les mêmes cas en Courant et Complet, d’abord avec cache vide puis avec réutilisation des entrées. Conserver aussi les cas inchangés. Pour le corpus privé, vérifier identifiants, empreintes et positions. Ne pas intégrer les 116 répliques réservées au réglage.
2. Utiliser [le pipeline de tests](../../src/tokenizer/corpus-pipeline.ts) comme point de départ. Il omet les composés nominaux nécessitant un pack. Ajouter une simulation explicite des deux packs pour les mesures qui en dépendent. Vérifier que les clés d’état suivent le même parcours que dans [le script de contenu](../../src/content/index.ts).
3. Mesurer les transitions par axe et par famille. Pour chaque dénominateur, indiquer les cas comparables, améliorés, dégradés, inchangés et non tranchés. Distinguer le nombre d’occurrences, de répliques et de formes distinctes. Publier les contre-exemples synthétiques des régressions sans les diluer dans une note globale.
4. Réserver les vérifications visuelles à la fixture Chromium et les cartes à un export simulé conforme au [contrat Anki](../anki-card-formatting.md). Une simulation locale ne valide ni Re:ANIME réel ni un envoi Anki. Chronométrer séparément Node et le navigateur si le coût d’affichage est en jeu.

## Mesurer la conservation des statuts

**Cible idéale pour chaque refonte : zéro perte de statut « connu » ou « ignoré » à identité lexicale inchangée.** À données constantes, compter séparément les mots et les occurrences qui perdent chacun des deux statuts, en distinguant imports et choix manuels. Inclure les passages de « connu » à « ignoré » et inversement, invisibles à la couleur. Relever aussi les retours au mining et les héritages abusifs. Présenter chaque écart avant livraison avec la graphie, les clés avant et après, la cause probable et la décision proposée.

## Validation et décision

Le premier rapport doit permettre de retrouver un écart jusqu’à la clé et à l’étape responsables. Vérifier que le détecteur échoue si l’on injecte volontairement un mauvais intervalle, un sens faux ou un statut perdu dans une sortie de test. Documenter la commande de rejeu et les versions utilisées.

Pour les modifications futures, suivre [les contrôles du dépôt](../testing.md), notamment `npm.cmd test -- segmentation` et `npm.cmd test -- frequency-corpus` selon les modules touchés. Pour le rendu, prévoir `npm.cmd run test:e2e`. Respecter [l’ordre des tests et du build](README.md#éviter-de-casser-lextension-installée). Toute perte d’un choix manuel, confusion d’homophones ou carte visant le mauvais mot doit être examinée individuellement avant livraison.
