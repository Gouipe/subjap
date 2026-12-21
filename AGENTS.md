# SubJap · Extension Chrome/Edge pour apprendre le japonais

## Collaboration

- Priorité à l’apprentissage avant le confort et l’esthétique. Signaler les compromis et justifier brièvement les choix utiles par les sciences de l’apprentissage (charge cognitive, attention à la forme, génération, répétition espacée, expertise).
- Avant d’ajouter ou de modifier une fonctionnalité, clarifier ensemble le comportement attendu si nécessaire. Si le besoin est clair, coder directement. Si une clarification suffit, poser la question directement. Si plusieurs arbitrages significatifs restent ouverts, utiliser la skill `grilling`.
- Poser une seule question à la fois, y compris avec `grilling`. Une capture montre l’existant par défaut.
- Concevoir d’abord pour Re:ANIME (Artplayer, Jimaku). Préserver Netflix, YouTube et la fixture.

## Développement

- Chercher une solution générale. En linguistique, s’appuyer sur les ressources lexicales existantes. Si aucune solution générale fiable n’est trouvée, me le dire clairement et ne pas coder d’exception en dur.
- Signaler spontanément les régressions avérées ou possibles, même hors périmètre. Par exemple, vérifier sur le corpus que les mots connus ou ignorés conservent leur statut après un changement de découpage.

- Lire les documents pertinents dans `docs/` en commençant par `architecture.md`. Pour l’interface, l’overlay, le mining ou les cartes Anki, lire aussi `PRODUCT.md` et `DESIGN.md`. Documenter uniquement les changements durables.
- Sous Windows, utiliser `npm.cmd` et `npx.cmd`. Commandes locales et Chrome disponibles selon la session. Utiliser un worktree pour les travaux longs, risqués ou parallèles. Préserver les modifications existantes.
- Sauf demande explicite, ne créer ni lancer de tests hors des cas suivants. **Aucune automatisation du navigateur sans demande explicite.**
  - Avant chaque commit de code, exécuter `npm.cmd run test:pedagogie` (acquis, tri et compteur, profils et chaîne du sous-titre à la carte) et corriger toute régression avant le commit. Le hook versionné `.githooks/pre-commit` le fait automatiquement si activé (voir `docs/testing.md`). Couvrir les nouveaux cas avec des données fictives. Revoir les écarts pédagogiques avant toute mise à jour de la référence.
  - Tokenisation, recherche dictionnaire ou rang de fréquence : adapter les tests unitaires existants, couvrir les nouvelles règles et lancer `npm.cmd test`.
  - Tokenisation (expressions comprises) : ajouter les phrases à `src/tokenizer/segmentation-corpus.txt` et lancer `npm.cmd test -- segmentation`.
  - Fréquence : ajouter les mots à `src/dictionary/frequency-corpus.txt` et lancer `npm.cmd test -- frequency-corpus`. Voir `docs/testing.md`.
- En cas d’échec, relancer uniquement le ou les tests en échec, sans relancer toute la suite. Avec Vitest, cibler le fichier et le nom du test avec `npm.cmd test -- <fichier> -t "<nom>"`. Le contrôle pédagogique avant commit reste obligatoire.
- Une fois l’implémentation vérifiée, committer uniquement les changements concernés. Après un worktree, fusionner dans `master` puis lancer `npm.cmd run build`. Si Vite ou les tests ont touché le `dist/` chargé par Chrome, arrêter leurs serveurs et refaire ce build en dernier.

## Journal des nouveautés

- Changement visible : une ligne courte en français dans `CHANGELOG.md` à la date du jour, sous Fonctionnalités, Corrections ou Refonte. Comparer à `origin/master`. Garder les lignes publiées intactes, corriger ou retirer les inédites sans doublon. Éditer avant la commande de commit. Pour `src/` sans nouvelle annonce (interne ou déjà couverte), utiliser `[sans changelog]`.
