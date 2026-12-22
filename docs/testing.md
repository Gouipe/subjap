# Vérification

## Tests unitaires et build

```powershell
npm.cmd test
npx.cmd tsc --noEmit
npm.cmd run build
```

Les tests Vitest sont à côté des modules (`src/**/*.test.ts`). `npm run build`
vérifie aussi le bundle du bridge Netflix (`scripts/verify-netflix-bridge.mjs`).

## Contrôle pédagogique avant commit

Activer le contrôle dans chaque nouveau clone avec `git config --local core.hooksPath .githooks`
(après vérification des hooks locaux existants). Le hook ignore les commits de
documentation. Pour les autres, il lance directement le script Node équivalent
à `npm.cmd run test:pedagogie -- --staged`
sur une copie temporaire de l’index Git et bloque le commit en cas d’échec.
La commande sans `--staged` vérifie les fichiers de travail. La commande
`npm.cmd run test:statuts` reste disponible pour le sous-ensemble rapide.

Le contrôle inclut les tests de statut et de rapprochement Anki ainsi que
[le parcours intégré](../scripts/pedagogie/chain.test.mjs). Il compare le
découpage, la fiche, le suivi, les fréquences, la décision i+1 et les champs
Migaku à la [référence versionnée](benchmark-pedagogique.md), à froid et dans les deux
ordres de visite. Les six profils de départ restent vérifiés sur la même phrase.

Les tests de stockage simulent IndexedDB en mémoire avec les lignes v6.
Ils couvrent les mises à jour Anki sous une décision manuelle, les retraits,
une réponse de synchronisation périmée et les conflits de lecture. Les tests
du pipeline vérifient les changements de pack en vol et les retours visuels.
Le corpus encode ces retours par la séquence littérale `\\n`.

Quatre contrôles complètent ce parcours avant chaque commit de code.

- [Acquis](../benchmarks/acquis.txt) conserve les 190 phrases et 408 unités de
  la version 8122e29. Chaque ancienne clé non vide est essayée séparément comme
  connue puis ignorée, par import et manuellement. Les espaces gardent leur place.
  Examiner toute nouvelle frontière avant de modifier cette référence. En cas
  de fusion ou scission voulue, garder un cas explicite vérifiant le sort des
  anciennes clés et des composants. Le contrôle distingue le statut propre de
  l’expression et le blanc hérité de ses composants.
- Le contrôle des graphies part aussi d’une autre écriture que celle de
  la réplique, avec un import contradictoire et une carte existante pour
  食べる. Il vérifie le retrait manuel et la séparation des homophones.
  Après régénération, `npm.cmd test -- segmentation` vérifie en plus chaque
  graphie de chaque groupe de verbes et d’adjectifs dans les deux sens.
- [Tri et compteur](../src/background/known-triage.test.ts) utilise Dexie avec
  IndexedDB en mémoire. Le parcours va de la sélection dans les options aux
  statuts relus dans les phrases. Il contrôle les homophones, les graphies
  alternatives, les rangs groupés, le curseur, la reprise et le compteur.
- [Profils](../scripts/pedagogie/profiles.mjs) ajoute huit vocabulaires fictifs
  de 100 à 6 000 mots, construits avec JPDB et le corpus Anime. Chaque profil passe par
  les deux packs et les trois sélectivités. Les contrôles portent sur les
  rangs limites et leurs voisins, les lacunes, les alias, les cartes existantes,
  les mots en apprentissage et les mots mis de côté. Les profils partagent
  les analyses UniDic des graphies enregistrées. Les décisions restent isolées.

Après ajout des dépendances de test, mettre à jour le clone avec `npm.cmd ci`.

Les deux archives JMdict sont téléchargées si absentes et réutilisées depuis
`node_modules/.cache/subjap/`, y compris depuis la copie temporaire.

Le premier passage du contrôle ciblé indexe les deux packs entiers. Il conserve
ensuite les entrées brutes de tous les candidats consultés, dans leur ordre
d’origine. Il reconvertit ces entrées et vérifie l’empreinte des listes de
candidats à chaque passage. Une requête inédite, même sans résultat, un cache
invalide ou une modification de l’archive, de Node ou du code d’indexation
déclenche une relecture du pack entier. Tous les scénarios sont rejoués.
Pour contrôler le parcours sans cette optimisation, lancer
`npm.cmd test -- scripts/pedagogie/chain.test.mjs`.

Les phrases et la table Conversation sont synthétiques. Le contrôle ne lance
aucun navigateur et ne contacte ni le profil de l’apprenant ni Anki.

La comparaison est stricte. Même une amélioration voulue peut modifier une
sortie de référence. Inspecter le triplet pack, mode, cas dans le diff Vitest,
puis lancer `npm.cmd run benchmark:pedagogique` pour examiner le rapport avant
de décider si la référence doit évoluer. Le hook ne la réécrit jamais.

## Corpus de découpage

[`src/tokenizer/segmentation-corpus.txt`](../src/tokenizer/segmentation-corpus.txt)
liste des sous-titres et les unités cliquables attendues, une phrase par ligne
(`空気読めない → 空気読めない=空気を読む`). Le test passe chaque phrase dans le
vrai UniDic puis dans la liste d'expressions embarquée, comme le content
script ; seuls les composés nominaux, qui demandent un pack JMdict installé, n'y
sont pas fusionnés.

```powershell
npm.cmd test -- segmentation
```

Le lancer après toute modification de `src/tokenizer/`, de
`src/dictionary/expression*.ts` ou de la liste d'expressions. Un correctif de
découpage y ajoute la phrase qui l'a révélé, ainsi que les cas proches qui
doivent rester séparés. Une ligne ne se modifie que si le nouveau découpage est
voulu, jamais pour faire passer le test.

## Corpus de fréquence

[`src/dictionary/frequency-corpus.txt`](../src/dictionary/frequency-corpus.txt)
donne, sur le même format, le rang Anime affiché pour chaque mot d'un sous-titre
(`捕れた！ → 捕れた=145|！=-`, `-` pour aucun rang). Le test
passe par UniDic, la clé de recherche du content script et le classement
Anime embarqué. Pour les noms en お ou ご, le test simule des entrées JMdict
avec les graphies et lectures de la liste vérifiée afin de vérifier aussi les composés fusionnés.
Dans `お話=149(話)`, le nom entre parenthèses indique la base attendue pour
Conversation quand elle seule figure dans la table fictive.
Ne jamais ajouter de copie du CEJC au dépôt ou au bundle.

```powershell
npm.cmd test -- frequency-corpus
```

Le lancer après toute modification de `src/core/frequency.ts`,
`src/dictionary/frequency.ts` ou de la liste de fréquence, et après un
changement de découpage. Mêmes règles d'ajout et de modification que pour le
découpage.

## Benchmark pédagogique

`npm.cmd run benchmark:pedagogique` rejoue les deux packs JMdict sur des cas synthétiques et compare clic, fiche, suivi, fréquence et carte à la [référence pédagogique](benchmark-pedagogique.md).

## Fixture navigateur

La fixture ([`tests/fixture/`](../tests/fixture/)) utilise les vrais modules
`NetflixAdapter`, `OverlayRenderer` et `WordPopover` avec un lecteur local qui
reproduit les points sensibles de Netflix : conteneur `.player-timedtext`,
barre de contrôle superposée et remplacement du `<video>` lors d’une navigation
SPA. Elle est déterministe et ne dépend ni d’un compte Netflix, ni du DRM, ni
du DOM de production.

```powershell
npm.cmd run test:fixture
```

Puis ouvrir `http://127.0.0.1:5173/tests/fixture/index.html` ; la page propose
des boutons pour chaque scénario (affichage, hover, popover, états, natifs,
remplacement SPA, options live…).

## E2E Playwright

[`tests/e2e/`](../tests/e2e/) démarre la fixture, lance Chromium et vérifie les
scénarios critiques : overlay et positionnement, popover et états de
vocabulaire, couleurs, regroupements UniDic réels, navigation Q/S/D, mining et
bundle du bridge Netflix.

```powershell
npx.cmd playwright install chromium   # une seule fois
npm.cmd run test:e2e
```

## Fréquences dans l’extension compilée

La fixture simule les deux rangs. Pour vérifier aussi le worker MV3, charger
`dist` dans un profil de test, puis ouvrir une vidéo avec des sous-titres
japonais, idéalement sous Artplayer. Bloquer le NINJAL au premier lancement
pour vérifier le rang Anime seul et **Réessayer** dans la popup. Rétablir
l’accès et relancer sans quitter une phrase en pause. Le rang Conversation
doit apparaître au survol suivant sans avancer dans la vidéo. Changer la
sélectivité sur une phrase à un seul inconnu, puis redémarrer le profil
hors ligne pour vérifier que les deux classements et le réglage persistent.

## Netflix réel

La fixture reste le test quotidien. Une vérification sur Netflix est un smoke
test complémentaire après une modification de l’adaptateur ou un changement
des sélecteurs Netflix. Le skill
[`debug-netflix-live`](../.claude/skills/debug-netflix-live/SKILL.md) décrit
comment inspecter un onglet Netflix en direct.
