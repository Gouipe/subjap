# 03 · Reconnaître les formes orales

[Retour au plan et au protocole commun](README.md) · Priorité proposée 3

## Question

Pour quelles formes familières l’utilisateur perd-il l’accès à la base lexicale, à la nuance grammaticale ou à une carte fidèle à ce qui est dit ? La forme entendue, le texte du sous-titre et la forme de dictionnaire peuvent différer.

## Ce qui existe déjà

[Le regroupement](../../src/tokenizer/group.ts) reconnaît notamment てる, ちゃう, じゃう, ちまう, じまう, des variantes de なきゃ et des interdictions en ちゃ. [L’arbitre](../../src/tokenizer/arbitration.ts) normalise certaines fins en ねえ lors de la recherche. [Le corpus](../../src/tokenizer/segmentation-corpus.txt) contient déjà 勉強しなきゃ et かもしれねえ. F28-255 illustre une réussite à préserver, avec かもしんねえ en surface et かもしんない comme lecture de référence.

Suivre la chaîne [conversion](../../src/tokenizer/convert.ts), [séparation](../../src/tokenizer/split-words.ts), regroupement, [restauration des positions](../../src/tokenizer/cue.ts), arbitrage et recherche de fiche. Relever le premier écart. Les pistes ci-dessous sont des hypothèses à mesurer.

| Famille | Comparaison | Risque à contrôler |
|---|---|---|
| Négation familière | 分かんねえ et 分からない | ねえ peut aussi interpeller. Garder la négation et la base verbale. |
| Obligation et condition | 行かなきゃ, 行かなきゃいけない, 行かなきゃ分からない | La condition peut introduire une conséquence sans exprimer une obligation. |
| Accompli et interdiction | 食べちゃった, 食べちゃだめ | てしまう et ては ne portent pas la même fonction. |
| État ou activité | 読んでる, 読んでいる | Préserver le verbe lexical, sa lecture et l’aspect. |
| Marqueur de discours | っていうか, というか | Distinguer une reformulation d’une citation suivie du verbe dire. |
| Contraction pronominale | そりゃ, それは | Distinguer le pronom topicalisé d’une interjection. |

## Méthode de reprise

1. Rechercher les variantes dans les sous-titres de travail, y compris les occurrences déjà groupées. Dédupliquer par réplique et intervalle, garder l’orthographe et les retours à la ligne. Compter les occurrences par famille avant de choisir une priorité.
2. Comparer chaque occurrence à une paraphrase standard contrôlée. Annoter séparément les unités cliquables, la tête, la lecture affichée, la lecture de référence, la fonction grammaticale, le statut et le mot cible de la carte. Signaler les cas où seule l’écoute permettrait de conclure.
3. Pour chaque famille, constituer une paire positive, un faux ami et un cas avec séparation visuelle. Inclure les interruptions, la ponctuation, la négation, les variantes polies et un exemple où la phrase ne contient pas la forme recherchée.
4. Si une transformation se justifie, la simuler sur une représentation auxiliaire. Ne jamais réécrire la chaîne du sous-titre. Vérifier la reconstruction exacte, les offsets UTF-16, la stabilité des objets en cache, la sélection et la mise en évidence dans [Migaku](../../src/mining/migaku.ts).

## Préserver les statuts des variantes orales

Lorsqu’une contraction conserve la même base et le même sens, viser le maintien du statut « connu » ou « ignoré » de la base. Tester chaque paire dans les deux sens, par exemple 読んでいる et 読んでる. Vérifier que la variante ne redevient pas candidate au mining et qu’une expression de sens différent reste indépendante.

## Critères de décision

Produire un bilan qui sépare formes déjà comprises, erreurs de segmentation, erreurs de lecture, pertes de nuance et cas incertains. Proposer une seule famille à améliorer d’abord, avec preuves de fréquence et contre-exemples. Un changement futur doit préserver les acquis du corpus, les clés des homophones et les décisions manuelles. Pour la validation, voir [les tests du dépôt](../testing.md) et [le benchmark pédagogique](04-benchmark-pedagogique.md).

## Bilan du 14 décembre 2026

Sur les 26 027 répliques de travail, recherche par motif sans les sauts de ligne puis retour aux intervalles d’origine. Les 116 répliques réservées sont exclues. Les deux packs ont rejoué les 2 037 occurrences candidates avant et après. Les décomptes sont des indices de couverture, pas des taux de réussite. Les motifs incluent les faux amis et ne couvrent pas toutes les flexions. Seule la famille retenue a été relue intégralement.

| Motif | Occurrences / répliques | Résultat et témoin contrôlé |
|---|---:|---|
| ねえ ou んない | 603 / 586 | 291 cibles portent une annotation de négation. 分かんねえ et 分からない retrouvent 分かる. ねえ、君 interpelle. F28-255 conserve la possibilité et la référence かもしんない. |
| なきゃ | 65 / 65 | 54 cibles mentionnent la condition négative ou l’obligation dans leur libellé. 行かなきゃいけない et 行かなければいけません explicitent le devoir. 行かなきゃ分からない garde deux unités. Une fin suspendue reste ambiguë. |
| ちゃ ou じゃ suivi de っ, う, い, だめ ou ダメ | 191 / 190 | 157 cibles indiquent l’accompli ou l’interdiction. 食べちゃった et 食べてしまった gardent le passé. 食べちゃだめ garde la même base avec une interdiction. |
| て ou で suivi de いる ou る | 1 125 / 1 108 | 1 076 cibles indiquent l’activité ou l’état. 読んでる et 読んでいる gardent 読む et よむ. 出る reste indépendant. |
| と ou って suivi de いうか ou 言うか | 33 / 32 | Les 33 clics initiaux s’arrêtaient à la particule. 14 reformulations détachées sont regroupées, dont 13 en というか et une en っていうか. |
| そりゃ | 20 / 20 | 19 clés 其れ. そりゃ無理だ et それは無理だ partagent la base. La topicalisation reste implicite. そりゃーっ est distinct. Une exclamation courte peut nécessiter l’écoute. |

### Décision

Seule la reformulation change. Le premier obstacle était l’absence des deux entrées dans les alternatives embarquées. La particule seule masquait le sens « ou plutôt ». Un clic sur la locution réduit le nombre de fragments à interpréter et préserve la forme entendue dans la phrase. Pour les graphies avec 言う, la prononciation ゆう diffère de la lecture de référence いう. La comparaison auxiliaire est limitée aux deux graphies exactes.

Les 14 changements se répartissent entre K (13) et F (1), aucun dans B. Parmi les 19 autres occurrences, six commencent une suite en から. Les autres comprennent なんというか, des reprises après un groupe nominal et des hésitations. Un espace ou une coupure de ligne avant la particule ne suffit pas pour exclure une citation. Certaines reformulations restent donc séparées. Inversement, une citation commencée dans la réplique précédente pourrait ressembler à un marqueur détaché. Sans écoute, la ponctuation reste un indice.

### Suivi et limites

Dans les deux packs, les six paires du tableau ont été rejouées dans les deux sens, avec statut connu importé et ignoré manuel, puis avec une coupure visuelle. Les 72 vérifications de statut, couleur blanche et absence de proposition automatique passent. Les unités reconstruisent le texte des 2 037 occurrences dans chaque pack. Deux mesures d’aspect partagent une réplique modifiée, avec la même tête et la même couleur. Les cartes et les positions sont simulées dans le [benchmark](../benchmark-pedagogique.md). Les autres familles n’ont pas fait l’objet d’une annotation sémantique exhaustive ni d’une validation audio.
