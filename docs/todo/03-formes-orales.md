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
