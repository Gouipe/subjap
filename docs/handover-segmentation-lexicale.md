# Reprise de l’étude du découpage lexical de SubJap

**13 décembre 2026 · Étude et prototype en mémoire uniquement.** Aucun changement de moteur, de pack par défaut ou de découpage n’a été livré. Ce document suffit pour reprendre sans l’historique du chat. Le prototype et les téléchargements temporaires ne sont pas des dépendances du projet.

## Point de départ

Dans `遊びにおいでよ` (« Passe me voir ! »), SubJap affiche une fiche bleue **いでる**, sans définition, classée Anime 3 134ᵉ et Conversation 1 179ᵉ. L’utilisatrice souhaite éviter l’accumulation de correctifs mot par mot. Le but est de choisir des unités utiles pour comprendre la phrase, consulter le dictionnaire et créer une carte.

| Niveau | Résultat |
|---|---|
| UniDic et découpage actuel sur cette phrase | `遊び｜に｜お｜いでよ` |
| Analyse de la fin | Préfixe お suivi de l’impératif いでよ du lexème 出でる. Le よ fait partie du morphème. |
| Cible | `遊び｜に｜おいで｜よ` avec よ particule finale |
| Fiche attendue | Graphie おいで, lecture おいで, tête JMdict お出で, sens d’invitation « viens ! », rang Anime 1 360ᵉ |

Les deux anciens rangs correspondent bien aux clés consultées. Jiten distingue いでる (3 134), 出でる (13 243) et おいで (1 360). Le [CEJC](https://www2.ninjal.ac.jp/conversation/cejc/cejc-wc.html) contient la ligne イデル / 出でる / 動詞-一般, rang 1 179, 96 occurrences. La table agrégée ne permet pas de dire combien proviennent de おいで. Recalculer le rang Conversation de la nouvelle unité selon les règles existantes, accepter son absence et ne pas imposer de couleur. Le pack complet contient aussi 出でる, donc une définition peut masquer une mauvaise segmentation.

**Orientation proposée** — garder Lindera/UniDic, utiliser JMdict pour départager des analyses locales avant les regroupements irréversibles, puis étendre cette approche si les mesures le justifient. Évaluer séparément le passage au pack Complet par défaut. Ces choix restent à valider.

## Avant de reprendre

1. Lire [AGENTS.md](../AGENTS.md), [architecture](architecture.md), [tokenisation](tokenization.md) et [tests](testing.md). Pour la popover ou le mining, lire aussi [PRODUCT.md](../PRODUCT.md) et [DESIGN.md](../DESIGN.md).
2. Vérifier `git status --short`, `git diff` et `git log -1 --oneline`. L’étude portait sur `b88fd5b` **avec des modifications locales** sur les fréquences, les honorifiques, Anki et les tests, notamment `src/core/honorifics.ts` alors non suivi. Un worktree créé depuis ce seul commit ne reproduit pas cet état. Identifier la base intégrant ces travaux avant de comparer les résultats. Préserver les changements de l’utilisatrice.
3. Pour une évolution architecturale, utiliser un worktree selon les consignes du projet. Si la session reste exploratoire, conserver les expériences hors de la production. Commencer par le parcours A ou B ci-dessous.

## Résultats à conserver et à reproduire

### Couverture du dictionnaire

Source [jmdict-simplified](https://github.com/scriptin/jmdict-simplified), version `3.6.2+20260817122448` épinglée dans [jmdict.ts](../src/dictionary/jmdict.ts). Courant contient 22 630 entrées (1,44 Mo téléchargés), Complet 218 461 (11,49 Mo). L’entrée **1270400** du Complet possède les graphies お出で / 御出で, la lecture おいで et des sens étiquetés `n` et `exp`. Elle manque au Courant et à la liste embarquée étudiée. おいでなさい et おいでになる ont leurs propres entrées.

| Rang Anime maximal inclus | Lignes | Courant + liste embarquée | Complet + liste embarquée |
|---|---:|---:|---:|
| 1 500 | 1 478 | 1 323 (89,5 %) | 1 476 (99,9 %) |
| 5 000 | 4 932 | 4 139 (83,9 %) | 4 925 (99,9 %) |
| 20 000 | 19 728 | 13 118 (66,5 %) | 19 603 (99,4 %) |

Pour reproduire, extraire chaque JSON des archives référencées dans `JMDICT_PACKS`. Former un ensemble avec tous les `kanji[].text` et `kana[].text` du pack, puis ajouter `headword`, `reading`, `spellings[]` et `readings[]` de [la liste embarquée](../public/expressions/jmdict-expressions.json). Pour chaque ligne à trois champs de [Jiten Anime](../public/frequency/jiten-anime-top20000.tsv) dont le deuxième champ respecte le seuil, tester l’appartenance exacte du premier champ. Compter les lignes, sans dédoublonner ni pondérer par les occurrences.

Cette mesure ignore les homophones, le POS, le sens choisi et les formes réellement produites en contexte. Elle ne prédit pas le taux de fiches correctes. Sur les 113 clés de fréquence distinctes du corpus de segmentation, 112 trouvaient au moins un terme de recherche dans chaque ensemble. Ce petit corpus discrimine donc mal les packs.

### Comparaison des moteurs et risque de fusion

Avec [SudachiPy](https://github.com/WorksApplications/sudachi.rs) 0.7.0 et SudachiDict Core 20261015, les modes A, B et C ont tous produit `遊び｜に｜お｜いでよ`. Même séparation du préfixe pour おいでね, おいでなさい, おいでになる et お出でよ. Aucun bénéfice démontré sur cette famille. Ne pas généraliser aux composés nominaux. Les 202 Mo du fichier Core local et les 46,9 Mo du WASM UniDic ne mesurent pas la même chose.

Sur **19 des 113 phrases** du [corpus](../src/tokenizer/segmentation-corpus.txt), au moins une suite de deux unités attendues ou plus forme une graphie ou lecture présente dans l’ensemble Complet + liste embarquée. Pour refaire le comptage, enlever les annotations `=clé`, concaténer chaque intervalle contigu et compter chaque phrase une seule fois. Exemples à protéger : 暑い時には, 今ではありません, 食べることにする, 後になって分かった, これはいける. Il s’agit de conflits potentiels, pas de 19 régressions mesurées.

## Parcours A — approfondir l’étude

1. Établir la référence avec `npm.cmd test -- segmentation` puis `npm.cmd run benchmark:unidic -- benchmarks/unidic-corpus.synthetic.json`. Le [benchmark](benchmark-unidic.md) montre l’analyse brute. Pour les unités pédagogiques, utiliser `segment()` de [corpus-pipeline.ts](../src/tokenizer/corpus-pipeline.ts). Ce harnais inclut les expressions embarquées mais exclut les composés nominaux du pack installé.
2. Sur un échantillon local de 300 à 500 sous-titres Re:ANIME provenant de plusieurs épisodes si disponibles, annoter séparément les frontières souhaitées, la tête, la lecture et le sens pertinent. Inclure des phrases ordinaires, des homographes et des contre-exemples. Réserver des épisodes à l’évaluation finale. Ne pas versionner les sous-titres protégés. Créer des cas synthétiques minimaux pour les tests durables.
3. Comparer à moteur constant Courant et Complet, puis avec et sans sélection lexicale. Compter séparément fusions abusives, coupures abusives, fiches sans définition, sens erronés et identités de mining incorrectes. Mesurer aussi temps d’import, mémoire maximale, stockage IndexedDB, latence médiane et p95 par cue à froid et à chaud. Conserver les exemples qui changent de résultat.
4. Prévoir une trace locale activable dans le harnais montrant morphèmes, intervalles candidats, lecture, POS, motif de rejet, choix final, clés de fréquence et d’Anki. Évaluer une optimisation globale par programmation dynamique seulement si les conflits entre candidats qui se chevauchent justifient cette complexité.

## Parcours B — commencer l’implémentation

### 1. Refaire le prototype avec un périmètre borné

Le prototype intervenait après `toLinderaToken` et avant `groupTokens`. Il utilisait un index JMdict complet en mémoire uniquement pour l’expérience. Voici son principe, sans liste de mots imposés.

~~~text
Indexer les entrées ayant à la fois n et exp parmi leurs sens.
Pour chaque lecture commençant par お ou ご, indexer les couples
    (graphie, lecture) et (lecture, lecture) vers la tête JMdict.
Pour un préfixe 接頭辞 suivi d’un verbe 動詞 :
    si forme 連用形, essayer le préfixe et le radical tels quels
    si forme 命令形 terminée par よ, essayer aussi la variante
        sans le dernier よ dans la surface et la lecture
    sinon conserver les morphèmes
    si le couple surface/lecture est attesté, proposer une unité nominale
        et, si détaché, un token よ de type 助詞
    garder l’analyse initiale comme solution de repli
Laisser ensuite agir les règles grammaticales et les expressions existantes.
~~~

**Portée réelle.** Le prototype a conservé les 113 découpages et les clés explicitement annotées. Le filtre a trouvé 101 têtes possibles, mais en testant les graphies isolées il n’a changé que les familles おいで et お決まり. Il laisse お帰りなさい et お疲れさま en plusieurs morceaux. Le cas お決まりになりましたか peut être une construction honorifique productive. Le faire arbitrer en contexte avant d’élargir la règle. Vérifier les restrictions graphie/lecture et les homonymes, car le prototype combinait naïvement graphies et lectures d’une entrée.

### 2. Intégrer sans bloquer la lecture vidéo

- [cue.ts](../src/tokenizer/cue.ts) restaure les offsets UTF-16 et les retours visuels. [group.ts](../src/tokenizer/group.ts) appelle [split-words.ts](../src/tokenizer/split-words.ts) avant les chaînes verbales. Intervenir assez tôt pour détacher よ et éviter que なさい soit absorbé par いで. Un simple regroupement de tokens entiers après coup échoue sur いでよ.
- Représenter chaque candidat par son intervalle, sa graphie, sa lecture, sa tête, son POS, ses composants et la justification. Conserver les morphèmes originaux intacts. En cas de découpe interne, reconstruire aussi les composants pour que よ ne figure jamais deux fois. Vérifier la concaténation exacte, les offsets, le furigana et la stabilité du cache.
- Première option à évaluer : générer un petit sous-ensemble attesté via [update-expression-data.mjs](../scripts/update-expression-data.mjs), avec les définitions nécessaires au mode Courant. Vérifier comment fournir cet index au traitement synchrone. La liste actuelle est chargée par le service worker. La modifier seule ne rend pas ses données disponibles à `groupTokens`. Éviter de charger tout JMdict dans chaque onglet.
- Autre option : conserver les analyses concurrentes jusqu’à la recherche groupée de [content/index.ts](../src/content/index.ts), puis rejouer localement le regroupement sur les zones retenues. Réutiliser les caches et l’invalidation à l’installation d’un pack. Éviter une requête par mot. Comparer les coûts avant de choisir.
- Préserver l’ordre des [composés nominaux](../src/dictionary/compound.ts) et [expressions](../src/dictionary/expression.ts). Utiliser lecture, morphologie et contexte comme contraintes. La fréquence ne devrait départager que des analyses déjà plausibles. Vérifier [frequency-term.ts](../src/core/frequency-term.ts) et les identités de [Token](../src/core/types.ts). Ne pas transférer automatiquement une carte ou un statut de 出でる à お出で.

### 3. Tests d’acceptation

| Entrée | Résultat attendu ou décision à prendre |
|---|---|
| 遊びにおいでよ | `遊び｜に｜おいで｜よ`, clé お出で, définition d’invitation accessible, rang Anime 1 360 |
| こっちにおいで / おいでね / おいでよね | Une cible おいで, particules séparées |
| お出でよ / 御出でよ | Conserver la graphie, vérifier l’identité commune et le rang de chaque variante |
| おいでになる / おいでになった | Le prototype retrouve l’expression complète, y compris au passé |
| おいでなさい / おいでください | Prototype `おいで｜なさい` et `おいで｜ください`. Décider si l’entrée autonome おいでなさい doit primer et fixer la cible de mining |
| 出でよ / いでよ / 急いでる | Conserver les impératifs sans préfixe et la conjugaison de 急ぐ |
| お決まりになりましたか / お待ちください / お読みください | Vérifier le sens et protéger les constructions productives |
| 遊びにおい suivi d’un retour visuel puis でよ | Une cible commune aux fragments, よ hors surlignage et texte Anki intact |

Ajouter les phrases au corpus de segmentation, les mots au corpus de fréquence si le classement change. Lancer `npm.cmd test -- segmentation`, `npm.cmd test -- frequency-corpus` et `npx.cmd tsc --noEmit`. Compléter par les tests des modules touchés. Pour l’intégration, vérifier fixture et E2E selon [testing.md](testing.md), puis Re:ANIME avec Courant, Complet et sans pack. Contrôler le changement de pack en cours de lecture, la fiche, le mot connu et la carte créée. Aucune de ces validations navigateur n’a été faite pendant l’étude.

### 4. Traiter le choix du pack séparément

Si les mesures sont satisfaisantes, proposer Complet pour une nouvelle installation en laissant Courant disponible. Préserver les installations existantes. Dans [jmdict.ts](../src/dictionary/jmdict.ts), le pack Courant réutilise `JMDICT_DEFAULT_URL`. Changer cette seule constante ferait télécharger le mauvais fichier sous le libellé Courant. Définir les URL indépendamment, puis choisir un défaut partagé entre [options/index.tsx](../src/options/index.tsx) (actuellement `JMDICT_PACKS[0]`) et [service-worker.ts](../src/background/service-worker.ts) (URL de repli). Tester les deux choix explicites et le défaut.

Pour toute livraison, suivre les règles du projet sur le changelog, la documentation durable, la fusion du worktree et le build. Ne retirer une règle existante que lorsque sa couverture et ses contre-exemples sont repris par le nouveau mécanisme.
