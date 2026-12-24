# Architecture de SubJap

## Vue d’ensemble

SubJap est une extension de navigateur Manifest V3 qui transforme les
sous-titres japonais d’un lecteur vidéo en support d’apprentissage :
détection des cues, tokenisation, affichage enrichi, consultation du
dictionnaire, marquage des mots connus et création de cartes de mining.

L’architecture sépare le traitement interactif, exécuté dans la page vidéo,
des opérations persistantes ou privilégiées, exécutées dans le service worker.
Les interfaces entre ces deux contextes sont centralisées dans
[`src/core/types.ts`](../src/core/types.ts) et [`src/core/messaging.ts`](../src/core/messaging.ts).

```mermaid
flowchart LR
  V[Lecteur vidéo / sous-titres] --> A[Adaptateur de plateforme]
  A --> C[Content script\nnormalisation + segmentation]
  C --> T[Lindera + UniDic WASM\ncontrat + cache LRU]
  C --> M[Service worker\nmessages typés]
  M --> D[(IndexedDB\nDexie)]
  C --> O[Overlay DOM\npopover + modal de mining]
  M --> AK[AnkiConnect\nlocalhost:8765]
  P[Popup / Options / Onboarding] --> M
  P --> S[(chrome.storage.local\nréglages et état onboarding)]
```

## Entrées et composants

Le manifeste est construit par Vite et `@crxjs/vite-plugin` à partir de
[`src/manifest.ts`](../src/manifest.ts). Il déclare :

- un service worker : [`src/background/service-worker.ts`](../src/background/service-worker.ts) ;
- un content script lancé à `document_end` sur les pages web ; les bridges de
  Netflix et YouTube restent limités à leurs domaines ;
- une popup React et une page Options React ;
  - le binaire Lindera + UniDic embarqué dans le bundle du content script ;
- les permissions de stockage, d’injection et les accès réseau nécessaires au
  téléchargement de JMdict et à AnkiConnect.

Les principaux modules sont organisés ainsi :

| Module | Responsabilité |
| --- | --- |
| `src/core/` | Types partagés, bus de messages, options, réglages IA et schéma Dexie. |
| `src/background/` | Persistance, lookups, statistiques, création de cartes, AnkiConnect et installation. |
| `src/content/` | Orchestration du pipeline dans la page vidéo et gestion des interactions. |
| `src/adapters/` | Adaptateurs spécialisés Netflix et YouTube. |
| `src/core/adapters/` | Registre des adaptateurs et fallback HTML5 générique. |
| `src/vocabulary/` | Identité, graphies attestées, priorité des décisions et statut présenté dans la phrase. |
| `src/tokenizer/` | Adaptateur Lindera + UniDic, contrat morphologique, regroupements et cache LRU. |
| `src/subtitles/` | Normalisation, segmentation et parseurs SRT/VTT/ASS prêts pour l’import local. |
| `src/dictionary/` | Conversion JMdict et index de recherche ; le service worker interroge les entrées persistées. |
| `src/overlay/` | Rendu DOM vanilla des cues et popover de définition. |
| `src/mining/` | Modal de création de carte, TTS, capture d’image et client AnkiConnect. |
| `src/popup/`, `src/options/`, `src/onboarding/` | Surfaces UI et configuration initiale. |
| `src/ui/` | Thème partagé des pages de l’extension : palette, typographie, focus et transitions. |

L'identité visuelle de référence est décrite dans [`PRODUCT.md`](../PRODUCT.md)
et [`DESIGN.md`](../DESIGN.md). Les pages React importent
[`src/ui/theme.css`](../src/ui/theme.css), tandis que les surfaces injectées
dans la page vidéo et les cartes Anki reprennent les mêmes tokens dans leurs
styles isolés afin de ne pas dépendre du CSS du site hôte.

## Sélection de plateforme et capture des sous-titres

Le content script enregistre les adaptateurs dans un
[`AdapterRegistry`](../src/core/adapters/registry.ts), puis sélectionne le
premier adaptateur dont `isActive()` correspond à la page. Chaque adaptateur
implémente le contrat `PlatformAdapter` : découverte de la vidéo, émission des
cues, temps courant, vitesse de lecture, contexte d’épisode et contrôle des
sous-titres natifs.

### Netflix

[`NetflixAdapter`](../src/adapters/netflix.ts) publie les segments de la piste
japonaise identifiée dans le lecteur, depuis un seul fichier de sous-titres.
L’affichage, la navigation et le mining utilisent ces mêmes segments
et leurs horaires ; plusieurs segments simultanés restent distincts. Une phrase
longue peut donc apparaître dans plusieurs sous-titres successifs.

Le catalogue [`SubtitleTrackCatalog`](../src/subtitles/timeline.ts) conserve
l’identité de l’épisode, de la piste, du fichier et du segment. Les différentes
variantes ou représentations d’une langue ne sont pas fusionnées par
chevauchement. Le bridge relaie la piste japonaise active, y compris après un
changement tardif de piste, et l’adaptateur conserve cette identité pendant le
téléchargement MV3. En l’absence d’identité du lecteur, une correspondance de
texte affiché non ambiguë parmi les pistes disponibles permet un repli.

Sans piste officielle utilisable, une piste japonaise HTML5 fournit ses segments
horodatés ; à défaut, le DOM fournit un historique des blocs observés. Un
`MutationObserver` regroupe les mutations pendant 60 ms. Les horaires
`data-start` / `data-end` sont conservés lorsqu’ils existent ; sinon le début
est estimé au moment de la première observation et la fin reste provisoire.
Aucun partage de mots ou de lignes ne fusionne deux blocs. Les observateurs
sont réattachés lorsque le lecteur est recréé par la navigation SPA.

Le contrat et les limites sont détaillés dans
[`subtitle-timeline.md`](subtitle-timeline.md).

Les pistes officielles et l’historique de navigation sont isolés par identifiant
Netflix `/watch/<id>`. Le bridge conserve l’identifiant de lecture trouvé sur
le manifeste autour de chaque `timedtexttracks` et n’annonce que les pistes dont
l’identifiant correspond exactement à la route active. Une piste découverte
sans identité exploitable est ignorée, sauf lorsque son chargement est déclenché
par le changement temporaire de piste sur la session de lecture active : le
bridge exige alors que `getMovieId()` sur cette session corresponde au
`/watch/<id>` courant, puis recoupe aussi l’identifiant interne de la piste avec
celui du manifeste. Lors d’un changement d’épisode dans le même document, le
bridge et l’adaptateur vident les pistes de l’ancienne lecture et invalident les
téléchargements encore en vol. Une réponse tardive ou un manifeste préchargé
pour un autre épisode ne peut donc pas apparaître pendant un silence.

Pour le mode bilingue, le bridge Netflix est injecté dans le monde de la page
à `document_start`. Il observe les métadonnées `timedtexttracks` et relaie
uniquement les URLs officielles disponibles. L’adaptateur demande ensuite le
contenu au service worker via le bus MV3 ; le téléchargement ne passe donc pas
par le `fetch` du contexte de la page, ce qui évite les bloqueurs qui modifient
ce dernier. Les pistes TTML/DFXP/VTT sont ensuite choisies selon la préférence
persistante de l’utilisateur (français ou anglais), avec l’autre langue en
repli ; la valeur « aucun » désactive cette piste. Le japonais reste toujours
la piste d’apprentissage et la piste
restaurée après une sonde Netflix ; sa piste capturée et identifiée fournit
les segments de référence, avec le DOM comme repli lorsque cette piste manque. Avant d’associer une
réponse à la piste secondaire, le bridge vérifie aussi la langue déclarée ou
dominante de son contenu afin qu’un sous-titre japonais ne soit pas étiqueté
FR/EN par erreur.

La popup importe séparément une piste principale et une piste secondaire
locales, en SRT, VTT ou ASS. Chaque piste a son propre décalage. La principale
est traitée comme du japonais et remplace la piste japonaise native ; la
secondaire remplace la traduction native sur Netflix et YouTube. Les fichiers
sont conservés dans `chrome.storage.local`. Netflix et YouTube gardent leurs
identifiants de vidéo historiques ; les autres lecteurs sont indexés par une
empreinte de leur URL canonique. Les anciennes traductions locales restent
disponibles dans l’emplacement secondaire.

Le bridge annonce aussi la langue originale du titre : la piste audio que
Netflix marque `isNative` (« Japanese [Original] »). Pour un titre japonais
sans piste japonaise, le content script ouvre le même bandeau Jimaku que sur
Re:ANIME ; sans traduction FR ni EN, il installe une traduction depuis
OpenSubtitles ([`background/opensubtitles.ts`](../src/background/opensubtitles.ts)).
Pour ces deux recherches, le service worker lit dans le monde de la page les
métadonnées Netflix (`/nq/website/memberapi/release/metadata?movieid=<id>`) :
nom de la série dans la langue du profil, saison et épisode
([`readNetflixEpisode`](../src/core/episode.ts)). Jimaku ayant une entrée par
saison, l’entrée dont le nom annonce la saison est choisie ; les dramas et
films japonais sont cherchés parmi ses entrées hors anime. OpenSubtitles
trouve la série par son titre ou ses traductions (`/features`, `full_search`),
puis la liste de l’épisode ; une seule traduction est téléchargée, car une clé
gratuite en permet 5 par jour. Elle est recalée une fois sur le japonais
(fichier local, sinon piste Netflix) ; un fichier de traduction importé par
l’utilisatrice ne l’est jamais.

Le masquage des sous-titres natifs est piloté par une classe sur `<html>` et
une règle CSS document-level. Cette approche résiste à la recréation du DOM
Netflix et aux styles `visibility` inline de ses descendants. Les pistes
natives sont toujours masquées dès que l’overlay les remplace.

### YouTube

[`YouTubeAdapter`](../src/adapters/youtube.ts) prend en charge les vidéos
classiques `/watch?v=…`, y compris les changements de vidéo sans rechargement.
Il choisit une piste japonaise du créateur en priorité, puis une piste japonaise
automatique. Une piste FR/EN du créateur fournit la traduction selon le réglage
habituel, avec l’autre langue en repli. Les pistes secondaires générées ou
traduites automatiquement par YouTube sont exclues. La préférence peut aussi
désactiver complètement la piste secondaire. Les pistes locales SRT/VTT/ASS
sont prioritaires lorsqu’elles sont importées dans le rôle correspondant et
utilisent des clés `youtube:<id>` ; les clés Netflix existantes sont conservées.

Le script [`youtube-bridge-entry.ts`](../src/youtube-bridge-entry.ts), injecté
dans le monde MAIN à `document_start`, lit les métadonnées du lecteur et observe
ses réponses de sous-titres `fetch`/XHR sans modifier leurs contenus. Il tente
également un téléchargement JSON3 dans la page ; si ce fichier manque, il
demande au lecteur de charger la piste japonaise sélectionnée. Pour une piste
secondaire manquante, une fois le fichier japonais disponible, il sélectionne
temporairement cette piste puis restaure le japonais après réception ou au
bout de quatre secondes. Cette sonde est isolée par vidéo et ne remplace pas
la chronologie japonaise de l’overlay. Les requêtes
signées réellement émises par YouTube servent ainsi de repli. Aucun service
tiers ni clé API n’est utilisé pour obtenir les sous-titres.

Le parseur [`subtitles/youtube.ts`](../src/subtitles/youtube.ts) accepte JSON3,
SRV3, XML historique et VTT. Les événements d’ajout à une même fenêtre sont
rattachés au segment source ; les fenêtres automatiques successives ne doublent
pas les phrases en conservant leurs anciennes lignes à l’écran. Le catalogue
commun conserve un fichier par piste avec des instantanés et des horaires
partagés entre overlay, Q/S/D et mining.

Chaque navigation reçoit une génération distincte, même pour un retour à la
même vidéo. L’adaptateur rejette les réponses d’anciennes sessions, vide les
phrases et suspend la navigation et l’overlay pendant les publicités ou lorsque
l’identité du lecteur ne correspond pas à l’URL. Un changement de contexte
ferme aussi l’exercice et le mining ; la capture audio abandonne sa relecture
sans déplacer la nouvelle vidéo vers l’ancien horaire.

Les Shorts, lecteurs intégrés et directs ne sont pas pris en charge. Une vidéo
doit exposer une piste japonaise exploitable : SubJap ne transcrit pas l’audio
et ne traduit pas une autre langue vers le japonais. Si YouTube refuse les
fichiers de sous-titres, les sous-titres natifs restent accessibles. Les API
internes et les sélecteurs YouTube peuvent évoluer ; le fonctionnement réel
reste à vérifier sur le lecteur après rechargement de l’extension.

### Adaptateur HTML5 générique

[`GenericHtml5Adapter`](../src/core/adapters/registry.ts) suit l’horloge d’un
élément `<video>` HTML5 visible et publie les fichiers locaux importés dans les
rôles principal et secondaire. Il choisit une vidéo en lecture, puis la plus
grande vidéo visible en pause. Les lecteurs qui ne rendent pas de `<video>`
accessible ne sont pas pris en charge. Les bridges spécialisés Netflix et
YouTube restent distincts ; sur les autres pages et dans toutes les frames, le
content script utilise cet adaptateur générique.

Le content script est injecté dans toutes les frames, car les sites de
streaming intègrent souvent leur lecteur dans une iframe d’un autre domaine.
Une frame secondaire ne démarre SubJap qu’à l’apparition d’un `<video>`. Elle
demande l’URL de l’onglet au service worker (`tab:url`) pour indexer les
imports locaux comme la popup, qui sonde toutes les frames. La capture d’image
d’une frame hors plein écran passe par le canvas, car le recadrage de
`captureVisibleTab` serait relatif à la frame.

Pour les lecteurs [Artplayer](https://artplayer.org) et
[Vidstack](https://vidstack.io), le script MAIN
[`player-bridge-entry.ts`](../src/player-bridge-entry.ts) liste, à la
demande de l’adaptateur de sa frame, les fichiers SRT/VTT/ASS présents dans les
réglages des instances `Artplayer.instances`, ou les pistes `subtitles` /
`captions` de `media-player.textTracks` (Vidstack, dont les `<track>` laissés
dans la page n’ont pas de fichier), avec leur code de langue. L’adaptateur choisit
([`core/player-subtitles.ts`](../src/core/player-subtitles.ts)) une piste japonaise sans
SDH, puis SDH en repli, et des pistes FR/EN selon la préférence habituelle ;
les pistes partielles (Forced, signes, chansons, doublage IA) sont écartées.
Sans traduction FR/EN en texte, une traduction en images (PGS `.sup` des
Blu-ray) est lue par [`pgs.ts`](../src/subtitles/pgs.ts) pour ses seuls
horaires : jamais affichée, elle sert de référence à la synchronisation et au
choix du fichier Jimaku. Il télécharge lui-même les fichiers et redemande la liste tant qu’elle est vide ou
que la source vidéo change. Le japonais est nettoyé par
[`japanese-cleanup.ts`](../src/subtitles/japanese-cleanup.ts) : furigana
aplatis `漢字(かな)`, marques de direction et, pour SDH, noms et bruitages
entre parenthèses ou crochets. Quelle que soit la source, `content/index.ts`
enveloppe l’adaptateur actif pour retirer du japonais tout passage entre
parenthèses ou crochets (`japaneseDialogueCue`) et écarter les lignes qui
n’en contiennent pas d’autre : overlay, copie, navigation et minage voient le
même texte. Les imports locaux restent prioritaires rôle par
rôle. Le masquage natif cible `.art-subtitle` et le canvas libass ; il n’a
lieu que si les sous-titres du lecteur doublonnent ceux de SubJap (piste
japonaise proposée, traduction affichée par SubJap ou préférence **Aucune**).
Sinon, le lecteur affiche une traduction que SubJap ne sait pas lire
(transcription IA du doublage, images) et elle reste visible. Pour une
traduction en images ainsi visible, `pgs.ts` lit aussi la place des lignes
sur l’image : l’overlay garde le japonais à hauteur fixe au-dessus de la
hauteur qu’atteignent presque toutes les lignes du bas (95ᵉ centile), en
fenêtre comme en plein écran.

## Pipeline de rendu

Le chemin principal est le suivant :

1. L’adaptateur émet un tableau de `SubtitleCue`.
2. [`normalizeCueText()`](../src/subtitles/normalize.ts) retire les balises
   HTML/ASS, décode les entités et normalise les espaces.
3. [`tokenizeCue()`](../src/tokenizer/cue.ts) utilise les frontières de phrase
   de [`segmentForTokenization()`](../src/subtitles/segment.ts). Les points de
   suspension et les simples retours visuels ne coupent pas l'analyse ; aucune
   limite arbitraire de 80 caractères ne coupe un mot. Les espaces et retours
   à la ligne du texte normalisé sont restitués après analyse, avec des offsets
   UTF-16 dans la cue. Les lignes vides et marqueurs explicites de locuteur
   restent des frontières. `splitIntoSentences()` reste un utilitaire de
   découpage de présentation, hors du pipeline de tokenisation.
4. Lindera + UniDic est initialisé paresseusement depuis le monde isolé du
   content script. Le chargement WASM est singleton, borné par un timeout et
   réinitialisable après erreur.
5. Chaque token est converti vers le contrat partagé `Token` : surface, forme
   de dictionnaire naturelle, identité canonique, termes de lookup, lecture,
   POS, conjugaison et composants. Les offsets UTF-8 de Lindera sont vérifiés
   et la concaténation des surfaces sont vérifiés pour reproduire exactement
   la phrase. La lecture de la forme de dictionnaire est conservée séparément
   de celle de la surface conjuguée.
6. Les suites contiguës de noms, préfixes et suffixes nominaux sont recherchées
   par lot dans les graphies exactes du JMdict installé. Une suite trouvée
   devient une seule unité cliquable si sa lecture combinée correspond aussi à
   une lecture JMdict, avec un repli limité au rendaku. Ses composants
   morphologiques restent dans le token, et l'identité lexicale utilise la tête
   de l'entrée JMdict. La recherche s'arrête à quatre composants et retient la
   plus longue correspondance depuis la gauche ; sans dictionnaire ou
   correspondance exacte, UniDic reste inchangé. Les expressions nom +
   particule + verbe (空気を読む), conjugaison comprise, sont ensuite fusionnées
   d'après la liste embarquée `public/expressions/` via `dict:expressionBatch`
   (voir [`tokenization.md`](tokenization.md)).
7. Les états de mots (`known`, `unknown`, `learning` ou `ignored`) sont
   demandés au service worker, avec déduplication des requêtes en vol. Ils sont
   partagés entre les écritures d'une même identité lexicale reconnue par
   UniDic ou JMdict, mais jamais entre deux mots uniquement parce qu'ils ont la
   même lecture en hiragana. Pour retrouver les anciens marquages, les mots
   simples consultent aussi les graphies réellement enregistrées dans
   `wordStates` et `ankiWords`. Le message `word:spellings` ne transmet que
   les clés au content script. Celui-ci construit `VocabularyIndex` avec
   son UniDic, par tranches, et le reconstruit après une révision externe.
   Le tri applique la même analyse dans le service worker. Seules les formes
   de dictionnaire simples de même clé, lecture et catégorie sont candidates.
   Les graphies en kana et les changements de kanji ont des garde-fous
   supplémentaires. Une décision manuelle spécifique à la lecture prime
   sur une décision générale. À portée égale, la plus récente des décisions
   manuelles prime, puis les imports. Les clés des imports restent intactes.
   Le cache distingue clé, lecture, catégorie et liste de graphies consultées,
   y compris au préchargement. Les bases honorifiques et les formules ont
   une lecture exacte séparée. Le retrait revérifie la décision affichée
   dans la transaction d’écriture. Sur une lecture ambiguë, retirer un
   ancien statut général conserve celui-ci pour les autres lectures.
   Un mot ignoré est rendu blanc comme un mot connu, mais
   reste exclu du compteur de vocabulaire connu. Les interjections et fillers
   UniDic (`感動詞`, `フィラー`), ainsi que les expressions grammaticales sans
   tête lexicale (`grammarOnly` : `じゃないです`, `なんだ`), sans état
   enregistré ni carte Anki sont ignorés par défaut au rendu ; cet état dérivé n'est jamais persisté et un choix
   manuel (Connu, Ignorer, ou leur retrait) le remplace.
8. Le content script demande le nombre de mots connus et les deux rangs
   de chaque unité par lot. La clé de [`frequencyTerm`](../src/core/frequency-term.ts)
   réunit forme du dictionnaire, lecture de base, lexème et catégorie
   grammaticale principale. Les particules et auxiliaires isolés sont exclus.
   Le renderer calcule les couleurs une fois par phrase. Seul l’unique inconnu
   peut être souligné. Avec le réglage **Équilibrée**, le seuil vert est de
   1 000 plus le nombre de mots connus. **Stricte** applique 70 % de ce seuil,
   **Souple** 150 %, arrondis à l’entier inférieur. Si les deux rangs sont
   dans le seuil inclus, le mot est vert. Sinon il est bleu si au moins un
   rang est dans la première moitié du seuil. Un rang manquant ne satisfait
   aucun critère. Ces choix ne changent jamais les rangs affichés.

L’affichage donne la priorité à la cue la plus récente. Si la cue contient des
suites nominales candidates, le content script demande leurs entrées exactes en
un seul lot et peut regrouper les composants reconnus avant le chargement des
états de vocabulaire, de la présence Anki et des rangs de fréquence. La phrase
est peinte directement avec ses couleurs finales dès que ces métadonnées
répondent, sans passer par un blanc provisoire qui virerait au gris. Si elles
tardent plus de 150 ms (cache froid, UniDic en chargement), le texte brut puis
des tokens interactifs blancs sont peints en attendant. Pour que ce cas reste
rare, les métadonnées des cinq lignes suivantes d’une piste connue d’avance
(timed text Netflix) sont préchargées après chaque rendu. Chaque arrivée incrémente une révision : un traitement plus ancien
peut terminer ses lectures, mais ne peut plus remplacer la phrase courante. Les
lectures de mots d’une phrase sont groupées dans un seul message MV3 et les
résultats récurrents restent en cache. Au premier chargement, le sous-titre natif
reste visible jusqu’au premier rendu SubJap.

Le tokenizer est un singleton par content script et possède un cache LRU de
500 phrases. Les cues identiques sont ignorés grâce à une signature de texte.

Si Chrome invalide le contexte d’un content script après une mise à jour ou un
rechargement de l’extension, les échecs de messagerie ne sont jamais interprétés
comme des mots inconnus. L’overlay conserve un rendu neutre, désactive les
interactions qui ne pourraient pas être persistées et demande explicitement de
recharger Netflix pour joindre le nouveau service worker.

Les unités pédagogiques regroupent notamment les suffixes pluriels `ら`, `たち`,
`ども` et `がた` uniquement lorsque UniDic les marque comme suffixes ; les
composants morphologiques restent disponibles pour la popover et le mining.
Les verbes UniDic `非自立可能` peuvent servir de tête lexicale ; ce tag ne
prouve pas un emploi auxiliaire. Les regroupements couvrent aussi les adjectifs
et les chaînes de copule négatives, polies et passées. La popover expose les
composants et les indications grammaticales sans créer de statut connu pour
chaque flexion. Voir [`tokenization.md`](tokenization.md) pour le contrat et les
limites de ces regroupements.
Si Netflix remplace l’élément `<video>`, l’ancien overlay et le modal de mining
sont détruits puis recréés pour le nouveau lecteur.

Les cues publiées par l’adaptateur sont des instantanés : une correction de
fin provisoire conserve l’identité de l’observation, sans modifier celui déjà
utilisé par l’overlay ou le modal de mining. Un changement de bloc DOM
`A → A+B → B` produit des observations distinctes, sans accumulation de texte. Les seeks applicatifs sont traités comme une transition et leurs états
DOM intermédiaires ne deviennent pas des cues. La relecture destinée à
`AudioPhrase` ouvre en plus une session privée : elle peut observer le DOM pour
déterminer la fin d’une cue sans alimenter la timeline visible. La phrase et
ses bornes sont donc figées pour toute la durée du minage.

## Overlay et interactions

[`OverlayRenderer`](../src/overlay/renderer.ts) est implémenté en DOM vanilla
pour éviter de faire passer le rendu de chaque token par React. Le conteneur :

- est monté sur `document.body` en mode normal, puis dans l’élément plein écran
  lorsque le lecteur utilise l’API Fullscreen ; popover et mining
  suivent la même règle via `src/overlay/mount.ts` ;
- est en `position: fixed`, avec un z-index très élevé ;
- reprend les coordonnées de `video.getBoundingClientRect()` ;
- est repositionné périodiquement pour suivre resize, plein écran et contrôles
  du lecteur ;
- ancre les lignes en bas de la vidéo avec une marge inférieure pour éviter la
  barre de contrôle Netflix ;
- laisse les lignes interagir (`pointer-events: auto`) tout en laissant le
  conteneur global traversable.

Les événements sont délégués depuis le document :

- touche `C` seule : copie la phrase japonaise affichée sur une ligne et confirme
  brièvement l'action ; le raccourci est ignoré dans les champs éditables ;
- touche `X` seule : révèle la traduction secondaire de la phrase affichée
  jusqu'au changement de sous-titre ; le raccourci est ignoré dans les champs
  éditables ;
- survol d’un token : ouverture de la popover après 350 ms ;
- survol de la ligne japonaise : révélation d’une traduction secondaire masquée ;
- sortie : fermeture après une grâce de 200 ms pour rejoindre la popover ;
- clic : popover épinglée jusqu’à `Escape` ou clic extérieur ;
- popover : définition, bascule connu/inconnu et accès au mining.

La popover associe la forme de dictionnaire et sa lecture en hiragana à un
niveau indicatif OpenJLPT. Sans correspondance unique, elle affiche « JLPT — ».
La table locale est régénérée par `node scripts/update-jlpt.mjs` (sources et
licence dans `public/JLPT.txt`). Elle n’intervient ni dans le choix de lecture
ni dans les décisions de vocabulaire.

La navigation `Q` / `S` / `D` utilise la même chronologie que l’affichage,
sans refaire de correspondance par proximité temporelle. `S` reprend le segment
affiché ; lorsque plusieurs segments se chevauchent, le dernier commencé sert
de référence. `Q` et `D` visent le début distinct précédent et suivant ; deux
segments commençant ensemble partagent une position de navigation. Dans un
silence, `Q` et `S` reprennent le dernier segment commencé et `D` vise le
prochain. La cible est choisie dès l’appui, avant la mise en file du déplacement,
et une commande d’une ancienne session ou piste n’est pas exécutée.

La recherche utilise `dict:lookup` vers le service worker. Le pipeline épuise
les écritures exactes (forme de dictionnaire, identité canonique et surface)
avant les replis par lecture. Toutes les entrées candidates sont conservées
jusqu'au classement par catégorie grammaticale et lecture du mot de base.
`src/dictionary/match.ts` partage ce classement avec l'index mémoire de
`src/dictionary/index.ts`, réutilisable lorsque son chargement sera branché au
flux. Les packs nouvellement installés distinguent écritures et lectures ;
les packs existants restent utilisables avec une interprétation conservatrice
de leurs alias kana.

## Service worker et persistance

Le service worker ouvre la base Dexie `SubJap` au démarrage. Les tables
actuelles sont :

- `wordStates` conserve la décision visible par clé et le signal Anki éventuel sous une décision manuelle.
- `ankiWords` compte les notes par graphie et signale les cartes de compréhension étudiées.
- `encounters` agrège les [rencontres en immersion](rencontres.md) par clé Anki, uniquement sur cet appareil.
- `mineCards` : cartes de phrases, métadonnées de l’épisode et état SRS ;
- `pendingMines` : mots mis de côté avec **Plus tard**, avec la phrase
  tokenisée, l’image et l’audio, jusqu’à la création de leur carte ;
- `dictionaryEntries` : entrées JMdict converties ;
- `frequencyEntries` conserve JPDB v2.2 pour le tri des mots connus, le
  compteur et les exemples de l’enrichissement IA.
- `settings` conserve notamment le curseur du tri et la table CEJC locale.

Les handlers enregistrés dans le bus couvrent :

- `dict:status`, `dict:download` et `dict:lookup` ;
- `word:get`, `word:getBatch`, `word:set`, `word:unset` et `word:batch` ; `word:unset`
  retire une décision manuelle pour que le mot suive de nouveau Anki ;
- `mine:create`, `stats:get`, `frequency:batch` et `frequency:install` ;
- `mineLater:add`, `mineLater:setAudio`, `mineLater:list`, `mineLater:get`
  et `mineLater:remove` ; le badge de l’action compte les mots en attente ;
- `data:reset` ;
- `anki:status`, `anki:syncKnown`, `anki:setup`, `anki:addNote` et
  `anki:dueCount` ;
- `tts:speak`, actuellement sans effet dans le service worker car
  `speechSynthesis` est utilisé dans les contextes foreground.

Les erreurs asynchrones des handlers sont encapsulées par le marqueur
`__subjapError` afin que `sendMessage()` rejette réellement la promesse au
lieu de renvoyer `undefined`.

### Choix de lecture dans une réplique

La fiche propose les lectures de la graphie exacte lorsque la forme affichée
correspond à celle du dictionnaire. Les packs nouvellement importés conservent
les restrictions JMdict par graphie et par sens. Le rang Anime ordonne les
alternatives après la lecture active sans modifier le choix initial.
[Les choix manuels](../src/dictionary/cue-readings.ts) restent en mémoire pour
la session de sous-titres, par cue et offsets du mot. Ils sont réappliqués
après les composés, avant les fréquences. Le rendu et les deux parcours de
mining partagent le token choisi. Le choix seul ne marque aucun mot.
Quand JMdict confirme plusieurs lectures dans la fiche, le prochain marquage
manuel porte sur la clé lexicale suivie du séparateur U+001F et de la lecture
en hiragana. La clé de carte reste celle du mot. À lecture identique, les sens
ne sont pas séparés. Les anciens marquages et les imports sans distinction
de lecture restent utilisables. Le tri consulte aussi la lecture principale
JPDB avant de proposer un mot.

### Conservation des décisions

[Le stockage](../src/background/vocabulary-store.ts) conserve le format des décisions de la v6.
La v7 ajoute uniquement la table locale des rencontres.
Aucune réécriture initiale. Un marquage manuel conserve le dernier import local
dans le champ facultatif `anki` de la ligne. Chaque synchronisation Anki réussie
actualise aussi ces imports masqués. Un retrait révèle immédiatement le signal
restant, sauf si celui-ci rétablirait le statut retiré. Dans ce cas un choix
explicite « inconnu » le neutralise. Une suppression reçue du compte retire
uniquement la couche manuelle. Un ancien import déjà écrasé avant cette version
ne peut être reconstitué que lors d’une synchronisation Anki réussie.

La révision locale invalide les décisions dans tous les onglets. Les analyses
UniDic des graphies restent dans un cache borné, sans statut. Le compteur
résout les conflits entre variantes de prédicats vérifiées dans les deux sens
avant de dédupliquer les paires JPDB. Une correspondance contextuelle à sens
unique ne suffit pas pour fusionner deux acquis dans le compteur.

En l’absence de choix manuel, [l’arbitrage anglais](../src/dictionary/english-reading.ts)
peut corriger un nom simple si une seule réplique japonaise et sa traduction
anglaise identifiée se recouvrent au moins à moitié dans les deux sens.
Une seule lecture doit correspondre à une glose anglaise entière d’au moins
quatre lettres. Les deux fiches nominales doivent avoir la graphie en tête.
Seule une fiche courante classée dans les 5 000 premières de Jiten Anime
et de JPDB peut remplacer une fiche non courante. Toute autre lecture
classée dans une des listes embarquées bloque la correction. Le calcul reste
local, sans mémoriser la déduction ni modifier la clé de vocabulaire.
La table complète de Jiten est chargée à la demande pour cette vérification de graphie.
Le nouveau rang Anime par lexème ne sert pas à valider la lecture déduite par UniDic.

### Classements de fréquence

[`video-frequency.ts`](../src/background/video-frequency.ts) indexe séparément
les deux [sources](../public/frequency/README.md) une fois par vie du worker.
`frequency:batch` répond par clé avec les champs facultatifs `anime` et
`conversation`. Les deux corpus utilisent la même clé (lexème UniDic, lecture,
catégorie principale). Ainsi 捕る, 撮る et 取る partagent un rang sans changer
de fiche. Les homophones de lexèmes différents restent séparés. Anime est
calculé hors ligne sur des sous-titres de séries japonaises, par unité courte,
avec le dictionnaire embarqué. Chaque dossier de série contribue la racine
carrée du nombre d’occurrences du lexème dans l’épisode retenu. Les scores
s’additionnent avant le classement, ex æquo compris jusqu’au rang 20 000.

Après la clé exacte, Anime accepte une variante de graphie et de lecture
observée sans ambiguïté sous le même lexème et la même catégorie. Le comptage
applique la même lecture par défaut que la vidéo pour 私. Les expressions
absentes peuvent ensuite recevoir leur rang de graphie et de lecture Jiten
(`animeJiten`). Il reste distinct du score pondéré et la fiche en indique la source.
Le CEJC conserve ses rangs publiés, calculés avec des distinctions plus fines
(sous-catégorie du lexème, origine du mot et catégorie détaillée).

Pour les noms en お ou ご de la [liste vérifiée](../src/core/honorifics.ts),
la forme complète reste prioritaire, y compris avec le préfixe écrit 御.
À défaut, si la lecture correspond, le worker cherche le nom sans préfixe
avec sa lecture dans chaque liste. Le résultat inclut alors `animeBase`
ou `conversationBase` pour indiquer à quel nom appartient chaque rang.
La clé de cache et l’identité du mot restent celles du composé.

Le worker restaure la table CEJC à l’installation, au démarrage ou au premier
usage. Si elle manque, il télécharge directement auprès du NINJAL la seule
entrée utile du ZIP 2022.09 par plage HTTP. [`conversation-data.ts`](../src/background/conversation-data.ts)
vérifie la réponse 206, les tailles et le SHA-256 avant compactage. Le TSV
versionné reste dans IndexedDB sur ce PC. Aucun mot ni sous-titre n’est
envoyé aux fournisseurs. La vidéo continue avec Anime pendant le téléchargement.
`chrome.storage.local.subjap_conversation_status` signale `loading`, `ready`
ou `error`. En cas d’échec ou d’interruption, la popup propose une relance
explicite par `frequency:install`, réservé aux pages de l’extension. Lors du
passage à l’état prêt ou de sa perte, le content script vide le cache des
rangs, absences incluses, et relance la phrase à l’écran. La révision de la cue
écarte les réponses obsolètes, y compris celles du préchargement.

Pour `stats:get`, une paire kana/kanji du tri compte une seule fois si les
deux clés sont connues et si la lecture correspond au rang principal JPDB
des deux graphies. Le calcul laisse les états enregistrés et le curseur intacts.

### Format des messages et blobs

Le bus MV3 transporte des objets sérialisables. Les `Blob` ne traversent donc
pas directement `chrome.runtime.sendMessage` : le contrat de création de carte
prévoit des data URLs (`screenshotDataUrl`, `audioDataUrl`), puis le service
worker les reconvertit en `Blob` avant l’écriture IndexedDB. La capture
d’écran et l’extrait audio réel suivent ce chemin.

Les réglages légers sont séparés dans `chrome.storage.local`, sous la clé
`subjap_options`. [`DEFAULT_OPTIONS`](../src/core/options.ts) est la source
unique des valeurs par défaut et les changements sont appliqués en direct au
content script via `chrome.storage.onChanged`.

### Synchronisation entre PC (compte Google)

[`src/background/cloud-sync.ts`](../src/background/cloud-sync.ts) partage via
`chrome.storage.sync` les décisions manuelles (`source: "manual"` : Connu,
Ignorer, « inconnu » imposé contre Anki), le rang atteint dans « Mots déjà
connus » et `subjap_options`. Les états Anki ne sont pas partagés : chaque PC
les reconstruit depuis son Anki. Le prompt IA, les clés Jimaku et OpenSubtitles et « Plus tard »
restent locaux.

- Format ([`src/core/cloud-sync.ts`](../src/core/cloud-sync.ts)) : 32 items
  `sjw_00`…`sjw_31` choisis par hachage FNV-1a de la clé lexicale ; une entrée
  par ligne, `<statut><jour base 36 sur 3 chiffres><clé>`. Les modifications
  individuelles peuvent ajouter une ligne `!` suivie des millisecondes depuis
  minuit UTC en base 36. Les anciennes versions ignorent cette ligne et peuvent
  la perdre en réécrivant le lot. Le tri reste au jour près. Le quota Chrome
  (≈ 100 Ko, 8 Ko par item) tient quelques milliers de mots ; les Options
  affichent l’espace utilisé et avertissent dès 80 %.
- Après la première fusion d’un PC, la copie du compte fait foi. Les
  changements locaux passent par une file persistée
  (`subjap_sync_pending`) envoyée 2 s plus tard ; un échec (quota, limite
  d’écritures) est conservé dans `subjap_sync_error` et réessayé.
- Première fusion (`subjap_sync_merged` absent) : union des décisions locales
  et partagées, la plus récente gagne (à la précision du compte,
  égalité au profit du compte). C’est ce qui garde les mots marqués avant la
  synchronisation. Pour l’affichage, le compte gagne ; un PC seul partage le
  sien.
- Les changements venus d’un autre PC sont écrits dans IndexedDB, puis
  `subjap_word_states_revision` fait relire les états aux content scripts.
- « Réinitialiser ce PC » efface les données locales puis refait la fusion ;
  « Tout effacer, y compris dans mon compte Google » vide aussi le compte. Une
  suppression locale de `subjap_options` (relance de l’assistant) n’est pas
  propagée.

## Dictionnaire et installation

Le dictionnaire est JMdict-simplified, converti en `DictionaryEntry` par
[`src/dictionary/jmdict.ts`](../src/dictionary/jmdict.ts). Deux packs sont
proposés : un pack commun d’environ 22 000 entrées et un pack complet
d’environ 218 000 entrées.

Lors d’un téléchargement, le service worker :

1. récupère et décompresse l’archive gzip ;
2. convertit les mots JMdict ;
3. remplace les anciennes entrées IndexedDB par lots de 10 000 ;
4. marque le dictionnaire comme chargé dans `chrome.storage.local`.

Le téléchargement est donc réalisé hors de la page vidéo. Pendant la lecture,
la tokenisation et les lookups utilisent les ressources locales, sans appel à
une API de dictionnaire distante.

## Mining et AnkiConnect

Le mining est déclenché depuis la popover et ouvre
[`MiningModal`](../src/mining/modal.ts), un aperçu du verso Anki modifiable sur
place : mot, lecture, sens JMdict en pastilles (le premier retenu, trois
glosses au plus par sens),
vignette de l’image, phrase surlignée, audio et traduction, puis Notes. Le modal
peut :

- enrichir manuellement `Notes` avec Gemini Helium (effort `minimal`) via un endpoint
  Cloudflare Worker ; sa clé reste dans le secret du Worker ;
- découper l’audio réel du lecteur dans `AudioPhrase` quand le navigateur
  expose le flux audio ; la relecture couvre 300 ms avant le début de la cue et
  300 ms après sa fin, sans republier les transitions DOM provoquées par ses
  seeks dans la timeline des sous-titres ;
- capturer une image de la vidéo lorsque le navigateur l’autorise ;
- créer d’abord une carte locale dans IndexedDB ;
- pousser ensuite une copie vers AnkiConnect, en best effort.

**Plus tard** ne touche pas au lecteur. Le document offscreen, qui reçoit déjà
l’audio de l’onglet, en garde en continu les cinq dernières minutes (PCM
16 bits), horodatées à l’horloge murale. Les blocs y sont posés bout à bout
selon le nombre d’échantillons, pas selon leur heure d’arrivée, qui varie :
sinon de petits trous font grésiller la phrase. Côté page,
[`PlaybackClock`](../src/mining/playback-clock.ts) note à chaque
`timeupdate`, pause ou seek quand chaque instant de la vidéo a été joué. Une
fois la réplique entièrement entendue, le content script traduit ses bornes
vidéo en intervalles d’horloge murale (plusieurs si l’on a fait pause au
milieu) et demande la découpe au document offscreen (`tabCapture:cut`), sans
seek. Les bornes sont prises avec 0,3 s avant et 0,45 s après, car les
échantillons sont horodatés un peu après leur lecture. Ces marges sont
facultatives : une réplique atteinte par S/D/Q commence pile sur son premier
mot, et une pause juste après sa fin retarde la marge finale. Au bout de 3 s,
la réplique est donc découpée avec les seules marges entendues. Un changement
de vidéo déclenche aussi une dernière découpe avec ce qui a été entendu. Le mot attend dans
`pendingMines` ; la session de création rouvre `MiningModal` avec les médias
enregistrés. Une phrase sans audio n’est rejouée que si elle vient de la même
vidéo (`videoKey` : source et durée), jamais d’une autre.

L’enrichissement IA est lancé uniquement par le bouton du modal. Le service
worker construit d’abord, dans
[`ai-enrichment.ts`](../src/background/ai-enrichment.ts), une liste d’au plus dix
mots candidats par kanji, complétée si besoin par des mots fréquents.
En parallèle, la lecture entière normalisée permet de retenir au plus deux
homophones familiers (connus, en apprentissage, puis présents dans Anki).
Les deux sélections respectent les restrictions de graphie et de sens de JMdict.
Une graphie ambiguë exige une lecture attestée. Les lectures des notes Anki
et leurs statuts sont conservés dans `ankiWords.readings` à la synchronisation,
sans changer les statuts des sous-titres. La liste complète du vocabulaire n’est jamais donnée au modèle.

[`src/mining/ai-enrichment.ts`](../src/mining/ai-enrichment.ts) demande ensuite
une réponse JSON contrainte avec le profil `explanation` des explications de mot et de phrase.
Elle contient les contrastes entre homophones, les synonymes importants, la définition en
un mot de chaque kanji, au plus deux exemples familiers de même lecture et une
phrase mnémotechnique d’association lorsque le mot possède plusieurs kanjis.
Après génération, SubJap rejette les exemples absents de la liste locale et les
synonymes absents des entrées JMdict courantes. La phrase d’association doit
citer tous les kanjis du mot ; sinon, une seconde requête au même modèle corrige
uniquement cette phrase avant son affichage. Le texte validé est découpé par
[`ai-notes.ts`](../src/mining/ai-notes.ts) en paragraphes structurés (tuiles de
kanji et lignes libellées) que le modal édite sans exposer le format de ligne ;
il est resérialisé dans ce format, celui que le script de la carte transforme en
tuiles, et placé avant les Notes personnelles seulement lors de la sauvegarde. Une
seconde génération remplace uniquement ce texte IA.

« Expliquer la phrase » et « Expliquer le mot » passent aussi par le Worker,
avec Gemini Helium en effort `minimal` et une sortie JSON contrainte. Le Worker
choisit le modèle selon la tâche et reconnaît les anciens identifiants de modèle
pour les extensions déjà installées. Les clés restent dans Cloudflare.

La carte locale, y compris ses Notes combinées, reste la source de vérité : une
indisponibilité d’Anki ne fait pas perdre le mining. Le modal conserve alors la
carte locale, affiche l’erreur et permet de réessayer sans créer de doublon
local. Le service worker communique
avec AnkiConnect sur `127.0.0.1:8765`, crée automatiquement les sous-decks de
vocabulaire et
garantit le type de note exact
`Migaku Memory` avec les champs `Mot`, `Lecture`, `Phrase`, `Traduction`,
`Définitions`, `Notes`, `Image`, `AudioMot`, `AudioPhrase` et `Production`. Les médias sont
stockés par `storeMediaFile`, puis référencés dans les champs Migaku.
Le paquet externe utilise un type distinct, `Migaku Memory Import`, avec ce
même contrat de champs : cela évite le renommage automatique `Migaku Memory+`
par Anki tout en permettant la synchronisation globale des statuts.

Les deux modèles actifs génèrent une carte `Compréhension` et, lorsque le champ
`Production` est renseigné, une carte sœur `Production`. SubJap range ces cartes
dans `日本語::Vocabulaire::Compréhension` et
`日本語::Vocabulaire::Production`. Le bouton sur ordinateur ajoute le tag
`subjap::production-demandee` à la note. Sur AnkiMobile, le drapeau bleu de la
carte Compréhension transmet la même demande après synchronisation. Hors
révision, le service worker crée et range la sœur avant de retirer les marques
traitées, sans modifier la planification de la compréhension.

Toutes les notes Anki dont le champ `Mot` est renseigné sont recherchées dans
tous les decks au démarrage, au retour sur l’onglet et périodiquement. Le champ
est normalisé vers le lemme : SubJap conserve à la fois le nombre de cartes et
les éventuels tags `KNOWN`, `IGNORED`, `UNKNOWN` ou `LEARNING`. En complément,
`anki:syncKnown` recherche les notes ayant une carte `Compréhension` dans
`日本語` ou ses sous-decks avec `is:learn` ou `is:review`. L’apprentissage
initial et le réapprentissage après un oubli comptent. Les cartes de
production seules ne suffisent pas. Le résultat rejoint les tags dans une seule table indexée par identité
lexicale : un mot appris et tagué `KNOWN` ne compte qu'une fois.

Pour les bases des [noms vérifiés](../src/core/honorifics.ts), `knownBaseReading`
retient localement la lecture du nom connu ou ignoré, même si elle diffère de
celle attendue. Sans lecture (anciennes décisions, synchronisation du compte),
le nom préfixé hérite aussi du statut. Une lecture incompatible bloque cet
héritage. Dans Anki, seules les notes portant le statut prioritaire comptent
et une lecture compatible parmi elles suffit. Le content script demande la base
séparément dans le même lot et calcule le statut du composé au rendu, même si
le CEJC est indisponible. Aucun état supplémentaire n’est enregistré pour le
composé. Son état propre, ses cartes et ses mises de côté restent prioritaires.

`KNOWN` (explicite ou déduit des révisions) prime sur `LEARNING` et `UNKNOWN` ;
`IGNORED` conserve sa priorité et reste exclu du compteur. Les tags de tous les
decks, notamment `Migaku Memory::Status`, restent importés indépendamment de
la planification de leurs cartes. Les imports de statut sont réconciliés :
retirer un tag retire l’ancien état importé seulement si aucune autre note ou
carte acquise ne le justifie, tandis qu’un état manuel local reste prioritaire.
Une remise à zéro volontaire de la carte dans Anki, sa suppression ou sa sortie
de `日本語` peut retirer ce signal d’acquisition ; un simple oubli ne le retire
pas. Toutes les lectures Anki doivent réussir avant la réconciliation locale.
`KNOWN` et `IGNORED` sont blancs ;
un mot déjà présent dans Anki (les notes techniques `Migaku Vocabulary Status`
ne comptent pas comme présence, seuls leurs tags fixent l’état) ou marqué
`LEARNING` est grisé, sans trait, et n’est jamais proposé à miner. Un mot `UNKNOWN` sans carte existante n’est coloré (vert
ou bleu selon sa fréquence) que s’il est le seul mot non blanc de sa phrase,
c’est-à-dire le mot à miner : un mot grisé, y compris `LEARNING` ou déjà dans
Anki, empêche la coloration ; tout autre inconnu est seulement grisé. La
popover conserve les rangs disponibles dans tous les états et précise `Déjà miné` pour une carte existante.

SubJap laisse `AudioMot` vide lors de l’envoi à Anki ; la prononciation du mot
peut être fournie par HyperTTS depuis le champ `Lecture`. Si la capture du flux
Netflix est bloquée par le navigateur ou le DRM, `AudioPhrase` reste vide et la
carte demeure valide.

## Interfaces utilisateur

- **Onboarding** : page Options ouverte au premier install ; trois étapes pour
  installer le dictionnaire, configurer ou ignorer AnkiConnect, puis enregistrer
  les réglages d’affichage.
- **Popup** : statut du dictionnaire, statistiques locales, statut Anki,
  rappel de l’onboarding et réglage rapide du masquage des traductions FR/EN
  quand la phrase est entièrement connue.
- **Options** : installation ou réinstallation du pack JMdict, configuration
  du deck Anki, taille des sous-titres (en % : 100 % donne au japonais 4,2 % de
  la hauteur du lecteur, 14 px minimum, avec un aperçu 16:9) et furigana de
  l’overlay, masquage des
  sous-titres natifs, masquage conditionnel des traductions FR/EN, remise à
  zéro des données et relance de l’onboarding.

L’interrupteur global de la popup est persisté dans
`chrome.storage.local["subjap_enabled"]` ([`src/core/enabled.ts`](../src/core/enabled.ts)),
hors des options d’overlay. Le content script ne s’abonne à l’adaptateur,
n’installe ses raccourcis et ne charge UniDic qu’une fois activé ; à la
désactivation, il détruit overlay et adaptateur et rend les sous-titres natifs.
Un adaptateur détruit libère son bridge de page (`subjap:netflix-release`,
`subjap:youtube-release`) : les bridges continuent d’observer passivement mais
ne changent plus de piste dans le lecteur, et Netflix ne sonde la traduction
qu’après une première requête d’un adaptateur abonné. Le service worker affiche
le badge **OFF**.

La popup compare le `CHANGELOG.md` compilé dans l’extension
([`src/core/changelog.ts`](../src/core/changelog.ts)) à celui de la branche
`master` sur GitHub, lu au plus une fois par heure depuis
`raw.githubusercontent.com` et mis en cache dans
`chrome.storage.local["subjap_changelog_remote"]`. Les lignes absentes de la
version installée forment le bandeau « Mise à jour disponible ». Les lignes
apparues depuis le journal enregistré dans `subjap_changelog_seen` forment
l’encart « Nouveautés », affiché jusqu’au clic sur OK ; le premier lancement
enregistre le journal sans rien afficher.

Le bouton « Mettre à jour » passe par le native messaging host
`com.subjap.updater`. Sous Windows, `scripts/register-native-host.ps1` écrit dans
`%LOCALAPPDATA%\SubJap\native-host`, un lanceur qui fixe le `PATH` de Node et
Git et son manifeste limité à l’identifiant de SubJap, puis le déclare dans le
registre utilisateur de Chrome et d’Edge. Sous Linux, `scripts/register-native-host.mjs`
place le lanceur dans `$XDG_DATA_HOME/subjap/native-host` et le manifeste dans
le dossier `NativeMessagingHosts` de Chrome, Chromium et Edge sous
`$XDG_CONFIG_HOME` (par défaut `~/.local/share` et `~/.config` respectivement).
Le service worker
([`src/background/self-update.ts`](../src/background/self-update.ts)) tient le
port, ce qui le garde actif même popup fermée. L’hôte
([`scripts/native-host.mjs`](../scripts/native-host.mjs)) exécute
`scripts/update.mjs` qui choisit `update.ps1` ou `update.sh` selon le système.
L’hôte relaie ses étapes (`::subjap-step`) et son erreur
(`::subjap-error`). L’état est écrit dans `subjap_update_state` ; à la réussite,
le service worker l’efface puis appelle `chrome.runtime.reload()`. Un état « en
cours » trouvé par un nouveau service worker devient une erreur d’interruption.

Les pages React ne contiennent pas la logique de lecture : elles utilisent le
bus de messages et les modules partagés pour lire ou modifier l’état.

## Contraintes et décisions importantes

- Le support Netflix dépend de sélecteurs DOM (`.player-timedtext`) susceptibles
  de changer ; les sélecteurs sont regroupés dans l’adaptateur.
- L’overlay ne doit pas être remonté dans le stacking context du player : cela
  rendrait le texte visible mais pourrait empêcher hover et clic.
- Le chargement du WASM UniDic est borné par un timeout
  ([`src/tokenizer/index.ts`](../src/tokenizer/index.ts)) : un échec ne doit
  pas bloquer le content script.
- Les options d’overlay doivent rester définies dans `src/core/options.ts`.
- Les données binaires doivent rester en data URLs sur le bus, puis être
  converties en `Blob` côté service worker.
- L’overlay reste visible pendant la pause : c’est le moment où l’apprenant
  peut lire la phrase.
- Le push Anki est volontairement best effort ; la carte locale est créée
  avant toute tentative réseau.
