# SubJap · Extension Chrome/Edge pour apprendre le japonais

## Collaboration

- Priorité à l’apprentissage avant le confort et l’esthétique. Signaler les compromis et justifier brièvement les choix utiles par les sciences de l’apprentissage (charge cognitive, attention à la forme, génération, répétition espacée, expertise).
- Pour ajouter ou modifier une fonctionnalité, définir ensemble le comportement attendu avant de coder. Une question à la fois, avec une recommandation. Chercher d’abord dans le code, la documentation et les outils disponibles. Réserver les questions aux préférences et informations introuvables. Une capture montre l’existant par défaut.
- Avant et pendant l’implémentation, repérer spontanément les cas limites et les décisions produit implicites, notamment dans les comportements par défaut. Appliquer les règles déjà établies et résoudre les détails techniques en autonomie. Si plusieurs comportements restent plausibles et que le choix a un impact concret pour l’utilisateur, décrire la situation et ses conséquences, puis poser la question avec une recommandation avant de trancher.
- Concevoir d’abord pour Re:ANIME (Artplayer, Jimaku). Préserver Netflix, YouTube et la fixture. Corriger la cause commune des bugs.

## Développement

- En linguistique, privilégier les règles générales et les ressources lexicales existantes. Justifier toute exception mot par mot.
- À chaque modification, considérer ce que le besoin révèle du métier et réévaluer la représentation du problème dans le code. Repérer les conditions et exceptions qui s’accumulent, les règles dupliquées, les états incohérents possibles et les concepts dont la définition est dispersée.
- Prendre l’initiative des petits refactorings qui simplifient cette représentation et facilitent la modification tout en préservant les comportements existants. S’appuyer sur les besoins observés et éviter les abstractions spéculatives. Si le modèle mérite une remise en question plus profonde, la signaler et expliquer pourquoi.
- Avant une refonte, anticiper les effets de bord. Signaler spontanément les régressions avérées ou possibles, même hors périmètre. Par exemple, vérifier sur le corpus que les mots connus ou ignorés conservent leur statut après un changement de découpage.

- Lire les documents pertinents dans `docs/` en commençant par `architecture.md`. Pour l’interface, l’overlay, le mining ou les cartes Anki, lire aussi `PRODUCT.md` et `DESIGN.md`. Documenter uniquement les changements durables.
- Sous Windows, utiliser `npm.cmd` et `npx.cmd`. Commandes locales et Chrome disponibles selon la session. Utiliser un worktree pour les travaux longs, risqués ou parallèles. Préserver les modifications existantes.
- Sauf demande explicite, ne créer ni lancer de tests hors des cas suivants. **Aucune automatisation du navigateur sans demande explicite.**
  - Tokenisation, recherche dictionnaire ou rang de fréquence : adapter les tests unitaires existants, couvrir les nouvelles règles et lancer `npm.cmd test`.
  - Tokenisation (expressions comprises) : ajouter les phrases à `src/tokenizer/segmentation-corpus.txt` et lancer `npm.cmd test -- segmentation`.
  - Fréquence : ajouter les mots à `src/dictionary/frequency-corpus.txt` et lancer `npm.cmd test -- frequency-corpus`. Voir `docs/testing.md`.
- Une fois l’implémentation vérifiée, committer uniquement les changements concernés. Après un worktree, fusionner dans `master` puis lancer `npm.cmd run build`. Si Vite ou les tests ont touché le `dist/` chargé par Chrome, arrêter leurs serveurs et refaire ce build en dernier.

## Journal des nouveautés

- Changement visible : une ligne courte en français dans `CHANGELOG.md` à la date du jour, sous Fonctionnalités, Corrections ou Refonte. Comparer à `origin/master`. Garder les lignes publiées intactes, corriger ou retirer les inédites sans doublon. Éditer avant la commande de commit. Pour `src/` sans nouvelle annonce (interne ou déjà couverte), utiliser `[sans changelog]`.
