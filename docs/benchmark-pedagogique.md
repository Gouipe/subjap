# Benchmark pédagogique

[Protocole](todo/04-benchmark-pedagogique.md) · [Annotations](../benchmarks/pedagogie.synthetic.mjs) · [Référence observée](../benchmarks/pedagogie.reference.json)

Le [contrôle avant commit](testing.md#contrôle-pédagogique-avant-commit) partage les parcours de ce benchmark et exige la stabilité de toutes les sorties de référence, y compris les champs sans annotation.

## Rejouer

Depuis la racine, avec les dépendances du projet installées, exécuter `npm.cmd run benchmark:pedagogique`. Le premier passage télécharge les deux archives JMdict épinglées, ensuite l'exécution réutilise `node_modules/.cache/subjap/`. Les mesures restent sur le poste. La commande compare les sorties à la référence versionnée. Pour comparer deux états locaux, exécuter ces commandes de part et d'autre du changement.

```powershell
npm.cmd run benchmark:pedagogique -- --out test-results/avant
npm.cmd run benchmark:pedagogique -- --before test-results/avant/sorties.json --out test-results/apres
```

Le dossier de sortie par défaut est `test-results/pedagogie/`. Conserver ailleurs les relevés locaux à garder après un nettoyage de ce dossier. Le script refuse les cas, positions, options ou empreintes de corpus incompatibles. Pour établir une nouvelle référence après revue des annotations, déplacer l'ancienne puis lancer avec `--reference`. Cette option crée exclusivement le fichier de référence, sans écraser un fichier existant. Les observations identiques y partagent une liste de visites.

- `sorties.json` contient les versions et empreintes, toutes les unités, les champs Migaku simulés et les traces. Chercher le triplet `pack`, `mode`, `id`. Pour un écart de suivi, comparer les candidats `suivi.keys`, la clé retenue `resolved`, l'état stocké `trace.stored`, les graphies exactes des formules `trace.exact` et le rendu. Le compteur porte sur la base fictive entière après retrait éventuel, sans ajouter les héritages.
- `rapport.json` regroupe dans `summary` les transitions par pack, mode, famille et axe. `checks` garde chaque verdict, `details` les contre-exemples avec valeurs attendues et obtenues. `changes` liste les changements de suivi et les retours au mining. `losses` compte par statut et provenance les occurrences et les identités annotées distinctes perdues, même quand les deux statuts sont blancs. Une catégorie absente vaut zéro. `cache` compare chaque passage à froid et avec réutilisation.
- Une dégradation, un écart de cache, une perte, un statut incorrect, un héritage abusif ou un retour au mining donne un code de sortie non nul. Examiner aussi les cas non tranchés, notamment deux erreurs différentes sur le même champ. Les écarts pédagogiques identiques à la référence restent visibles. Le contrôle intégré injecte séparément un intervalle erroné, un faux premier sens, une perte de statut et une mauvaise cible de carte dans des copies en mémoire.

Les crochets de l'annotation délimitent la cible après nettoyage, en unités UTF-16. La mesure examine le token au début de la cible, y compris si le moteur le fusionne ou n'en garde qu'un fragment. La première glose de chaque sens sert de repère lié à la version de JMdict. Une liste de repères peut accepter plusieurs sens. `null` impose une absence, notamment pour un rang. « Sans objet » exclut une propriété inapplicable, « non évalué » une mesure laissée ouverte et « incertain » une interprétation indécidable. Une erreur sur un autre champ vérifié reste signalée.

## Dispersion et expressions · 22 décembre 2026

Sur les 258 observations, fiches, états, compteurs et cartes restent inchangés.
Les rangs Jiten de もしかして et お願いします rétablissent le vert au lieu du bleu
pour « retrait-connu » et « conflit ». Les voisins いけない et 困る des deux
exemples d’auxiliaire repassent au bleu.

## Rangs Anime par lexème · 22 décembre 2026

Les 258 observations conservent leurs unités, fiches, états, compteurs et cartes.
Dans les deux packs, la formule お願いします passe du vert au bleu dans le cas
« conflit » car seule Conversation fournit encore un rang. Les voisins いけない
et 困る des deux exemples d’auxiliaire passent du bleu au gris. Les trois
graphies de かかる partagent le rang 425 et gardent leurs statuts distincts.

## Négation du souhait en たくねえ · 14 décembre 2026

La référence passe à 43 cibles. Les 246 observations précédentes sont identiques à celles du moteur de `69f2775`. Les ajouts vérifient 見たくねえ sur deux lignes avec 見る connu par import et 裏切りたくねえ avec 裏切る ignoré manuellement. Les 12 écarts de suivi avant/après correspondent à la disparition du fragment gris ねえ. Les clés et les statuts des verbes sont inchangés.

Sur 26 027 répliques par pack, seules trois des dix occurrences de たくねえ changent. La cible inclut désormais la négation dans 見たくねえ, 裏切りたくねえ et やり合いたくねえ. Les sept autres étaient déjà correctes. Le pack Courant reste sans définition de やり合う.

## なきゃ après un auxiliaire en て · 14 décembre 2026

La référence passe à 41 cibles. Les trois ajouts distinguent l’obligation sur deux lignes, la condition avec conséquence et une fin suspendue. Comparés au moteur de `62e9acb`, ils améliorent uniquement la fiche dans les deux packs et les trois modes de cache. Les 228 observations antérieures restent identiques. Le rejeu des 26 027 répliques par pack modifie seulement les segments internes et les explications de neuf prédicats (cinq obligations, deux conditions et deux fins suspendues). Sur les 65 répliques en なきゃ, les clics, clés, statuts, rangs et cartes simulées restent identiques avec les profils vide, connu importé, ignoré manuel et inconnu manuel.

## Formes orales · 14 décembre 2026

La référence passe à 38 cibles, 31 répliques et 27 surfaces. Les quatre ajouts croisent deux variantes de reformulation avec une graphie familière connue par import et une graphie standard ignorée manuellement. Pour reproduire le départ, utiliser les nouvelles annotations avec le moteur de `4f737a7`. Les 204 observations des 34 cas historiques sont identiques avant et après.

Dans chaque pack et chaque ordre, les quatre cibles progressent sur les cinq axes. Les 24 changements de suivi correspondent aux statuts retrouvés sur la locution. Aucune perte, transmission abusive, dégradation ou divergence de cache détectée. Ces quatre cibles représentent deux répliques synthétiques. Le [bilan des six familles](todo/03-formes-orales.md) distingue les occurrences du corpus et les ambiguïtés restantes.

## Expressions complètes · 14 décembre 2026

La [fiche 01](todo/01-expressions-completes.md) a été rejouée sur `a30a825` puis avec les cinq familles activées. Sur les 29 cas d’origine, どうでもいい progresse au clic, à la fiche, au suivi et à la carte. Son rang était non évalué et la clé kana manquait dans l’attendu. La nouvelle annotation vérifie les deux clés et le rang Anime 1 083.

La référence versionnée conserve désormais les sorties **après** sur 34 occurrences, 29 répliques et 25 surfaces. Les cinq ajouts couvrent une graphie connue sur deux lignes, un adverbe, une conjonction, une pause avec statut ignoré et une négation partielle. Pour reproduire le point de départ élargi, utiliser les annotations actuelles avec le moteur de `a30a825` et conserver les sorties même si les statuts attendus manquent.

| Axe | Écarts Courant avant → après | Écarts Complet avant → après | Améliorés / dégradés / inchangés / incertains par pack |
| --- | ---: | ---: | ---: |
| Clic | 8 → 2 | 7 → 1 | 6 / 0 / 28 / 0 |
| Fiche | 11 → 5 | 9 → 3 | 6 / 0 / 27 / 1 |
| Suivi | 8 → 2 | 7 → 1 | 6 / 0 / 28 / 0 |
| Fréquence | 7 → 2 | 6 → 1 | 5 / 0 / 29 / 0 |
| Carte | 11 → 5 | 9 → 3 | 6 / 0 / 27 / 1 |

Les trois ordres concordent (204 observations). Les 36 changements de suivi correspondent aux six cibles par pack et mode. Aucune perte de connu ou ignoré, aucun héritage abusif, aucune réapparition de la cible au mining. L’incertitude de なんで来た？ demeure. La fréquence de la négation partielle reste sans rang comme attendu.

Sur 26 027 répliques privées, les deux packs modifient les mêmes 30 répliques. Les 27 expressions lexicales gardent leur statut propre et les trois négations partielles sont ignorées par défaut. La relecture est ciblée, sans estimation du rappel global. Les tableaux par occurrence et les simulations restent hors Git.

## Relevé initial du 14 décembre 2026

Moteur `1dff08a`, sans différence locale dans `src/`. Node 24.19.0, UniDic embarqué dans lindera-wasm-web-unidic 2.0.0, JMdict anglais 3.6.2+20260817122448 (22 630 et 218 461 entrées), Jiten Anime embarqué, quatre rangs Conversation inventés et sélectivité équilibrée. Les empreintes des scripts locaux et des ressources figurent dans la référence.

Chaque passage comprend **29 occurrences annotées, 24 répliques distinctes et 20 surfaces cibles distinctes**. Les profils différents d'une même réplique sont des occurrences distinctes. Les deux packs et les trois modes donnent 174 observations. Ne pas additionner ces répétitions pour estimer la couverture linguistique.

| Axe | Écarts Courant | Écarts Complet | Non tranchés par pack |
| --- | ---: | ---: | ---: |
| Clic | 3 | 2 | 0 |
| Fiche | 6 | 4 | 1 |
| Suivi | 3 | 2 | 0 |
| Fréquence | 3 | 2 | 0 |
| Carte | 6 | 4 | 1 |

Les trois modes sont concordants. Le rejeu à moteur constant donne 29 comparaisons inchangées par axe, sauf fiche et carte (28 et une incertitude sur le sens de なんで来た？). Aucun gain ni recul. Aucune perte de connu ou ignoré, aucun héritage indu et aucun retour au mining sur ces profils. Les écarts de suivi du tableau concernent des clés de cibles mal délimitées sans statut enregistré. Cette référence ne mesure pas l'effet historique des changements antérieurs à `1dff08a`.

| Cas | Premier écart et effet sur la carte | Décision proposée |
| --- | --- | --- |
| 正体がなんだかよく分からない | 何だか englobe なん, だ et か. La carte porte sur l'adverbe au lieu de l'interrogatif なん, clé 何. | Étudier la frontière avec et sans よく avant de classer les sens. |
| どうでもいい | Le clic s'arrête à どうでも. La carte perd le sens d'indifférence de どうでも良い. | Comparer la locution entière à どうでも答えていい. Le rang de la future unité reste ouvert. |
| 宇宙船 | Courant sépare 宇宙 et 船. Le clic initial exporte « univers ». Complet reconnaît le vaisseau. | Distinguer une lacune du pack d'une erreur de regroupement. |
| 橋が架かる | Courant conserve la clé ignorée 架かる mais choisit 掛かる et une durée. Complet donne le sens de franchissement. | Examiner une abstention quand la graphie précise manque au pack. |
| 命が懸かる | La clé connue 懸かる est préservée. La fiche de 掛かる et la carte proposent une durée au lieu d'un enjeu. | Étudier le classement des sens indépendamment du statut. |
| なんでも、明日は休みらしい | 何でも ouvre le libre choix et la carte reprend ce sens au lieu de l’ouï-dire. | Comparer à なんでも食べる avant de privilégier un sens selon le contexte. |

## Périmètre

Le rejeu reprend le chemin du [corpus UniDic](../src/tokenizer/corpus-pipeline.ts) en plaçant les composés nominaux avant les expressions. Il utilise les fonctions de production pour les clés, les héritages, la recherche lexicale, les rangs, les seuils et le formatage Migaku. [La simulation](../scripts/pedagogie/engine.mjs) reproduit en mémoire les lots et caches du contenu, la priorité et le retrait des décisions du worker, le compteur JPDB, les couleurs et la sélection initiale du premier sens. Revoir ces correspondances si les modules concernés évoluent. À froid, chaque cas a son propre profil. Les sessions partagées visitent les formules et les verbes dans les deux ordres. Les cas isolés sont rejoués après une première visite.

L'export simule un clic volontaire, y compris sur un mot blanc. Seule la proposition automatique dépend de la couleur. La modalité de 🌧降るかも suivi d'un saut de ligne et de しれない reste une cible grammaticale autonome, ignorée sans rang. Aucun accès à IndexedDB, Anki, aux pistes privées ou aux 116 répliques réservées. Les vérifications visuelles sur fixture et le fonctionnement réel de Re:ANIME restent hors de cette mesure Node.
