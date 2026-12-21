# Tokenisation des sous-titres japonais

## Contrat

Le pipeline conserve trois niveaux distincts : tokens morphologiques UniDic,
unités cliquables pédagogiques, puis entrée JMdict sélectionnée. Le moteur reste
Lindera + UniDic embarqué, dans le content script, avec son cache de phrases.

`tokenizeCue()` reçoit le texte déjà normalisé par `normalizeCueText()`. Les
surfaces retournées, concaténées, restituent ce texte avec ses espaces et ses
retours à la ligne. `startOffset` et `endOffset` sont des indices UTF-16 dans
cette cue normalisée, avec une fin exclusive ; ce ne sont pas les offsets
UTF-8 fournis par Lindera. Le convertisseur vérifie les offsets UTF-8 et
l'égalité des surfaces avec l'entrée, pas seulement leur longueur.

La segmentation analytique coupe aux ponctuations finales `。！？!?`, aux lignes
vides et avant les marqueurs explicites de locuteur en début de ligne. Elle ne
coupe ni aux points de suspension ni à une longueur fixe. Un retour visuel
simple est retiré uniquement du texte donné au moteur, puis réintroduit à sa
position d'origine ; les espaces restent des séparateurs. Les objets du cache
ne sont pas modifiés lors de cette restitution. L'ancien `splitIntoSentences()`
reste disponible pour le découpage de présentation.

La lecture et le contrôle pédagogique utilisent le même [pipeline lexical](../src/tokenizer/pipeline.ts).
Les locutions, composés et expressions conservent leurs priorités linguistiques.
[La sélection](../src/tokenizer/lexical-window.ts) vérifie que chaque fusion
restitue exactement sa portion du texte. Un saut visuel isolé entre deux
morphèmes reste dans les composants, sans empêcher la recherche de la graphie.
Un espace et une ligne vide restent des frontières pour les composés et expressions verbales.

Un groupe peut traverser un retour visuel. Ses fragments affichés partagent
le même token et le même index d'interaction. Le furigana d'un fragment n'est
affiché que si ses composants complets permettent de lui attribuer une lecture ;
la lecture du mot reste consultable dans la popover. La phrase Anki conserve les
retours via des `<br>` et le surlignage de toute la cible.

## Sélection lexicale avant les regroupements

Avant de rattacher les auxiliaires, [le sélecteur](../src/tokenizer/lexical-candidate.ts)
compare une analyse locale d’UniDic à un [extrait de JMdict](../src/dictionary/jmdict-prefixes.json).
`npm.cmd run expressions:update` régénère cet extrait avec les définitions.
Il retient les entrées classées à la fois comme nom et expression (`n` et `exp`) dont
UniDic découpe au moins une forme en préfixe et radical verbal. La lecture
en お ou ご doit être unique dans JMdict, sans restriction de graphie ni de
sens. Le content script dispose de cet index dès la tokenisation synchrone.
Le service worker ajoute les mêmes entrées aux expressions consultables avec
les deux packs et sans pack.

La graphie et la lecture doivent toutes deux correspondre. Pour un impératif
en よ, le sélecteur essaie de détacher la particule des deux formes.
Dans 遊びにおいでよ, la cible devient おいで et よ reste séparé. Les graphies
おいで, お出で et 御出で partagent la clé お出で, même quand UniDic fournit
déjà un seul nom. Le rang Anime dépend toujours de la graphie. Le mot
reste la cible devant なさい et ください. La passe des expressions peut
ensuite reconnaître おいでになる, y compris au passé.

Devant un verbe ou に suivi d’un verbe, seul un sens honorifique explicite
(`hon`) autorise la réanalyse du radical. Ainsi お決まり peut former un mot
isolé, tandis que お決まりになりましたか conserve le verbe 決まる.
Sans candidat compatible, les règles habituelles reçoivent les morphèmes
intacts, notamment pour 出でよ sans préfixe.

## Regroupements et grammaire

`非自立可能` désigne une possibilité d'emploi auxiliaire, pas un rôle syntaxique
déjà décidé par UniDic. Ces verbes peuvent donc démarrer un groupe conjugué.
Le rattachement comme auxiliaire nécessite le contexte de liaison `て` / `で`
et une identité lexicale autorisée, ou une contraction reconnue.

Les familles gérées comprennent les chaînes verbales, les adjectifs en `い`,
les adjectifs `形状詞` avec copule et les copules négatives, polies ou passées.
Les noms précédant un verbe en `する` restent séparés. Les particules intercalées
ne sont pas absorbées arbitrairement. Les pluriels restent conditionnés au POS
de suffixe.

Après le regroupement morphologique, le content script cherche aussi les suites
contiguës de noms, préfixes et suffixes nominaux, jusqu'à quatre morphèmes. Une
recherche groupée dans le JMdict installé ne fusionne que les suites dont
l'écriture combinée est une graphie exacte et dont la lecture concaténée
correspond à une lecture de l'entrée. Une seule alternance de rendaku est admise
au début d'un morphème suivant. En cas de chevauchement, la plus longue suite
est retenue depuis la gauche ; le POS et la lecture départagent les homonymes.
Les composants restent disponibles dans la popover, tandis que l'identité, le
statut connu et le mining utilisent la tête JMdict. Le classement porte sur le
composé entier. Seuls certains noms en お ou ご peuvent reprendre le
[rang Conversation du nom sans préfixe](architecture.md#classements-de-fréquence).
Ils peuvent aussi apparaître comme connus quand la base est acquise avec la
même lecture, sans partager les cartes ni les décisions manuelles du composé.
La popover montre la décomposition, mais le composé fusionné reste l'unique
cible interactive. Sans entrée exacte ou sans pack JMdict installé, les tokens
restent séparés. Les correspondances trouvées sont conservées en cache dans le
content script. Ce cache est invalidé et la cue réaffichée lorsqu'un nouveau
pack est installé.

Les expressions nom + particule + verbe (空気を読む, 気にする, 手を出す) sont
ensuite fusionnées d'après une liste embarquée
(`public/expressions/jmdict-expressions.json`, régénérée par
`npm run expressions:update`) : les expressions verbales `exp` du JMdict complet,
car le pack Courant n'en contient que quelques dizaines, ainsi que les adverbes
et conjonctions terminés par は (先ずは, 何時かは) que recolle `split-words.ts`.
Le service worker la charge au premier besoin, quel que soit le pack installé,
et `dict:lookup` y cherche aussi les graphies exactes. Le nom (éventuellement un composé déjà
fusionné), la particule `を` / `が` / `に` / `で` / `と` / `へ` et le verbe doivent
être contigus ; le verbe garde sa conjugaison et ses annotations
(空気を読めない). `を` et `が` peuvent manquer (空気読めない), sauf devant
`する`, qui reste un verbe en する. Un verbe potentiel, lemme distinct pour
UniDic (読める), est rapproché de sa base godan (読む) après échec de la forme
exacte. Une seule règle décide : l'entrée est cherchée par la lecture
concaténée, qui vérifie toute l'expression, verbe compris, et une de ses
graphies doit commencer par le nom suivi de la particule, tel qu'écrit ou sous
son lexème UniDic (はらがたつ et 腹がたつ donnent 腹が立つ, même si UniDic
prend たつ pour 経つ ; そこ, lexème 其処, ne devient pas 底をつく). Un nom dont
le lexème est lui-même en kana (ムキ) rejoint une entrée en kanji (向きになる)
par sa seule lecture, à condition que sa particule soit écrite. Les noms
formels こと, もの, ところ et ため (et 事, 物, 所, 為) n'ouvrent pas
d'expression : ことができる ou ことにする sont des tournures de grammaire dont
l'apprenant connaît déjà les mots, et 君のためにする n'est pas 為にする. Une
courte liste écarte aussi les idiomes dont l'entrée JMdict n'a pas le sens
littéral, le plus courant à l'oral : 目を見て話して (« regarde-moi dans les
yeux ») n'est pas 目を見る (« vivre une expérience »), ni 後になって (« plus
tard ») 後になる (« prendre du retard »). L'unité porte la tête JMdict comme
identité, montre la décomposition dans la popover et signale la particule
omise. Le tri des mots connus trouve aussi ces définitions dans la liste
embarquée.

Le `ば` conditionnel reste attaché à la forme en `仮定形` qui le précède
(話せば, 高ければ). La condition négative (なければ, ねば, なけりゃ, なきゃ,
なくては, なくちゃ) forme un bloc ; suivie de いけない / ならない / だめ, avec
leur fin polie ou passée, elle devient un bloc d'obligation (話さなければいけない).
`ないと` n'est rattaché que devant une telle fin d'obligation. De même,
ては / ちゃ / じゃ + いけない / だめ forme un bloc d'interdiction, ても + いい /
大丈夫 / 構わない un bloc de permission (なくても… : « pas besoin de »), et un
ちゃ / じゃ isolé reste attaché au verbe comme ては contracté. Chaque maillon
て + auxiliaire (ou contraction ちゃう, てる, とく…) forme un bloc expliqué par
son sens (てしまう : action accomplie, ている : en cours / état…), suivi de la
négation, de la politesse ou du passé portés par sa fin. L'ordre sur le radical
(連用形) reste aussi au verbe : `なさい`, verbe à part pour UniDic, ou sa forme
polie `なさいませ` (従いなさい, 休みなさいませ), et sa forme orale `な`, particule
finale pour UniDic (食べな). Après la forme du dictionnaire, `な` est une
défense (食べるな) et reste séparé.

Dans たくねえ, UniDic analyse parfois ねえ comme particule finale. Quand
たく est l’auxiliaire de souhait たい immédiatement suivi de cette particule,
le regroupement traite ねえ comme la négation ない. La lecture affichée reste
ねえ. La règle laisse intactes les interpellations et les formes nominales
comme ねえちゃん, ainsi que les analyses déjà négatives.

Après un auxiliaire en て ou で, même contracté, なきゃ a sa propre explication
dans la fiche. Une suite en いけない, ならない ou だめ signale l’obligation et
garde son clic et son statut. Devant un autre verbe autonome ou un adjectif
en い, la fiche indique la condition négative. En cas de doute, elle rappelle
les deux lectures possibles, notamment pour やってみなきゃ en fin de réplique.

Avant ces règles, une courte liste tenue à la main
([`split-words.ts`](../src/tokenizer/split-words.ts)) recolle les mots
courants qu'UniDic coupe en deux. Une règle tirée de JMdict fusionnerait aussi
それは ou 上は (机の上は). Dans les deux familles, la lecture du premier
morphème doit correspondre (木の実は, 要 lu かなめ restent séparés).

- Adverbes et conjonctions terminés par des particules : 実は, 要は, 実際は,
  まずは, 恐らくは, 時には, 今では, いつかは, ちなみに, とっくに, 一気に,
  さっさと (実 + は, 時 + に + は). Le mot ne doit pas être déterminé : après
  の, ん, un verbe, un adjectif, un auxiliaire ou un 連体詞, 時には reste
  « au moment où » (子供の時には). Devant ない ou ありません, で + は est la
  copule niée : 今ではなく明日 (« pas maintenant, demain ») reste séparé.
- Adjectifs en ない : 申し訳ない, もったいない, とんでもない. Le morphème
  fusionné reprend la morphologie de ない, si bien que le regroupement des
  prédicats ajoute sa flexion (申し訳なかった). 申し訳 et とんでも suivis de
  ある / ござる + ませ + ん (申し訳ありません, とんでもございません) sont le
  même mot, avec la politesse et la négation en annotation.

Les définitions sont dans tous les packs JMdict ou dans la liste embarquée
des expressions.

`components` conserve les morphèmes. `segments`, quand il existe, regroupe ces
morphèmes en blocs lisibles (話さ + なければいけない) pour la décomposition
affichée. `grammar` décrit négation, passé/accompli, politesse, souhait,
causatif, liaison, auxiliaire, condition ou obligation. La popover montre ces
informations et la décomposition. Pour les formes fléchies, le statut connu et
le mining restent attachés au mot de base ; pour les composés reconnus, ils
utilisent la tête JMdict. Les expressions grammaticales sans tête lexicale
unique conservent leur propre surface comme identité ; marquées `grammarOnly`,
elles sont ignorées par défaut tant qu'aucun statut n'est enregistré. Un mot
suivi d'un `ッ`/`っ` isolé (symbole pour UniDic, ex. `フン` + `ッ`) forme une
exclamation : une unité `感動詞` avec sa propre surface comme identité, ignorée
par défaut sans affecter le mot de base ; la recherche passe par la lecture
pour privilégier une entrée d'interjection. Toutes les graphies d'un
même lexème (すごい, 凄い, スゴイ) partagent un statut : la recherche réunit
leurs formes, si bien qu'un mot importé d'Anki sous l'une d'elles vaut pour
toutes. L'identité est le lexème UniDic sans la glose qu'il porte parfois
après un tiret : origine d'un emprunt (テレビ-television → テレビ) ou sens d'un
homographe (君-代名詞 → 君). Un ancien statut général de 君 vaut pour きみ et くん.
Lorsqu’une fiche propose plusieurs lectures, une décision manuelle distingue
désormais la lecture active. Voir [la conservation des décisions](architecture.md#conservation-des-décisions).

Pour le vocabulaire, une exception sépare 架かる, 係る et 罹る de 掛かる
lorsque la graphie identifie une autre entrée JMdict. 懸かる garde aussi
sa propre clé, car sa connaissance ne garantit pas celle du sens de durée.
La forme かかる continue à consulter 掛かる et かかる. Les décisions déjà
enregistrées sous 掛かる restent à cette clé.

Pour les verbes et adjectifs en い, le tri et les sous-titres consultent
aussi les graphies enregistrées qui partagent une entrée et une lecture
uniques dans JMdict complet. UniDic doit confirmer chaque forme isolée,
sa catégorie, sa lecture et une même clé. Pour régénérer cette liste après
mise à jour des dictionnaires, une fois les archives en cache, lancer
`npx.cmd vite-node --config vitest.config.mts scripts/predicate-spellings.mjs`.

Les lectures ambiguës restent hors de cette liste. Le suivi conserve alors
la clé proposée par UniDic, qui peut se tromper sur le sens en contexte.

La déduction de politesse se limite aux relations vérifiées dans
`src/core/polite-formulas.ts`. Le rendu vérifie la fiche, la lecture et
le contexte de chaque occurrence. Il consulte les graphies de la base
séparément pour détecter les contradictions, sans les ajouter aux clés de
la formule. Les préfixes des locutions englobantes sont contrôlés dans
la même réplique, en ignorant les espaces et les retours visuels.

Pour une expression sélectionnée par l’arbitre, le suivi consulte aussi la
graphie affichée, sans les sauts de ligne visuels, si elle et la tête
identifient une seule et même entrée dans le JMdict complet. Le générateur
calcule ces variantes avant distribution, indépendamment du pack installé.
Ainsi もしかして retrouve un état importé sous cette forme en plus de
若しかして. La lecture seule, les composants et les formes ambiguës comme
なんで (何で ou なので) ne fournissent aucune clé supplémentaire. Les
modalités grammaticales restent à part. Aucune migration n’est nécessaire.

`reading` décrit la surface ; `dictionaryReading` conserve la prononciation de
base fournie par UniDic. Le champ `reading` de Lindera est la lecture du
lexème (じゃ → ダ, 選ん → エラブ) : il ne sert qu'aux termes de recherche. Les
deux lectures sont dérivées des formes phonologiques, qui suivent le morphème
réel (来 → き, 本 → ぽん), en rétablissant l'orthographe kana des voyelles
longues et de ぢ/づ d'après la lecture du lexème. Une surface en kana est sa
propre lecture. Pour un composé, la lecture JMdict qui correspond à la
lecture combinée des morphèmes est préférée. La popover et le mining utilisent
ainsi une lecture de lemme plutôt que celle d'une chaîne conjuguée.

### Locutions complètes

Avant les composés, l’arbitre utilise les graphies et lectures JMdict embarquées indépendamment du pack pour distinguer les emplois suivants.

- と言うか et って言うか (2206220 et 2122590) annoncent une reformulation en début de réplique ou après une ponctuation, avec une séparation à droite. Un simple espace ou retour à la ligne à gauche peut appartenir à une citation. Le regroupement accepte un saut de ligne interne. La lecture de surface de 言う reste ゆう et la référence JMdict est いう. Ces deux entrées ont un sens unique identique et un renvoi explicite. Les quatre graphies en kana et kanji partagent le suivi sous と言うか, sans hériter de 言う. Le mot de carte et le rang restent propres à la variante.
- どうでも良い (2083140, adjectif en 良い) exprime l’indifférence. La fiche de どうでも reste disponible dans どうでも答えていい. Les deux lectures en いい et よい ont chacune leur rang Anime en kana.
- どうやら (1009020) marque une inférence. それなのに (2055520) marque l’opposition en début de réplique ou après une séparation, y compris le deux-points d’un locuteur. Après は dans 答えはそれなのに, それ reste un pronom.
- いくら何でも (2056860) exprime une concession. Un espace après いくら ou 幾ら peut appartenir à cette seule expression. Il reste dans la surface et les composants. La lecture et la clé de graphie l’omettent. Un changement de locuteur sans marque reste ambigu.
- とは限らない (2070730) porte la négation partielle. La fiche grammaticale laisse le prédicat précédent accessible et ne prend pas le statut de 限る.

Quand une expression sans statut propre contient au moins deux mots lexicaux et que tous sont connus ou ignorés, elle apparaît en blanc et ne bloque ni le repérage i+1 ni le masquage des phrases connues. Les particules et auxiliaires ne comptent pas. Une expression explicitement inconnue, en apprentissage ou en attente de mining garde la phrase visible. La fiche conserve le statut propre à l’expression.

## Sélection dictionnaire

La recherche examine toutes les formes orthographiques candidates avant tout
repli phonétique, y compris lorsque l'index mémoire ne trouve qu'une lecture
et que le dictionnaire persistant possède une écriture exacte. Dans chaque
niveau, le POS du mot de base et sa lecture départagent les entrées ; l'ordre
des formes et l'indicateur de vocabulaire courant servent de critères
supplémentaires. Le classement est partagé entre mémoire et service worker.

Les nouveaux imports JMdict conservent `spellings`, `readings` et les POS de
tous les sens. Les anciens packs fonctionnent sans réinstallation : les alias
kana d'une entrée à headword kanji sont traités comme lectures, faute de
métadonnées permettant de prouver qu'il s'agit d'une écriture. Réinstaller le
pack complète ces métadonnées, sans changer les statuts de vocabulaire.

## Limites

Il s'agit d'une analyse morphologique avec règles contextuelles locales, pas
d'une analyse sémantique complète. Les annotations de `れる` / `られる` laissent
explicite l'ambiguïté passif, potentiel ou honorifique. Les noms propres, formes
orales inhabituelles et changements de locuteur non marqués peuvent rester
ambigus. Le regroupement des composés ne considère que les suites nominales
contiguës de quatre morphèmes au maximum et ne désambiguïse pas le sens de la phrase.
Une expression n'est pas reconnue si un mot s'intercale (空気を全然読めない) ou si
sa particule change (空気も読めない).
Le classement JMdict n'applique pas non plus les restrictions entre chaque
écriture, lecture et sens. Le tokenizer Lindera reste synchrone ; les éventuels
composés candidats ajoutent une recherche JMdict groupée et asynchrone par cue.
