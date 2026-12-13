---
name: pousser
description: Publier SubJap sur origin/master à la demande de l’utilisateur (« pousse », « publie », « mets en ligne »). Vérifier le journal et confirmer la publication. Un commit local seul ne déclenche rien.
---

# Publier SubJap

La popup compare le journal embarqué à celui de GitHub. Seules les lignes nouvelles déclenchent une annonce. Compter environ dix minutes selon les caches. Le bouton « Mettre à jour » installe la version.

1. Depuis la racine de SubJap, lancer `git fetch origin`, `git status -sb` et `git log --oneline origin/master..HEAD`. S’arrêter si la branche n’est pas master, si l’arbre est sale, si la branche est en retard ou divergente, ou si aucun commit ne reste à pousser. Expliquer le constat. Ne jamais forcer ni publier une autre branche.
2. Examiner `git diff origin/master -- CHANGELOG.md` et `git log --format="%h %s%n%b" origin/master..HEAD`. Appliquer AGENTS.md. Rétablir les lignes publiées modifiées ou supprimées. Résumer chaque bénéfice visible en français, environ dix mots, sous la date du jour et la bonne catégorie. Condenser les retouches inédites et supprimer les essais annulés. Commiter les seules corrections du journal dans une commande séparée.
3. Vérifier `npx.cmd tsc --noEmit`, puis `npm.cmd run build` sans serveur Vite concurrent. En cas d’échec, arrêter la publication. Recompter les commits et vérifier que l’arbre est propre. Noter le SHA à publier.
4. Si l’utilisateur n’a pas déjà confirmé cette publication précise, poser une seule question avec le nombre de commits, les lignes exactes par catégorie ou l’absence d’annonce et les éventuelles corrections. Proposer « Pousser maintenant » et « Je teste encore ». Si la personne préfère tester, ne rien pousser et rappeler de recharger l’extension puis l’onglet vidéo.
5. Après confirmation, vérifier que le SHA et la branche sont inchangés. Lancer `git push origin master`, puis `git status -sb`. Vérifier que master est alignée sur origin/master et résumer ce que la popup annoncera. En cas de rejet, rapporter la cause sans forcer.
