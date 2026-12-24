# Mode d’emploi — SubJap, Migaku et Anki

## Mise en place (une fois)

1. Installer AnkiConnect dans Anki et laisser Anki ouvert pendant l’usage de
   SubJap (`127.0.0.1:8765`).
2. À la racine du dépôt, exécuter `npm install`, puis `npm run build`.
3. Dans `chrome://extensions`, activer le mode développeur et charger le dossier
   `dist` du dépôt. Après chaque nouvelle compilation,
   cliquer sur **Recharger**.
4. Suivre l’assistant des Options : un fil en 9 points montre la progression,
   en deux groupes. **Configuration** (1–4) : dictionnaire, Anki, affichage,
   mots déjà connus. **Découverte** (5–9), avec **← Précédent** sur les
   slides 6 à 9 : la page **Les couleurs des mots** donne la
   légende des sous-titres : gris (inconnu), vert et bleu (à miner, selon les deux
   classements, seulement si c’est le seul inconnu de la phrase), blanc pointillé
   (en cours) et blanc (connu). Si Anki n’est pas connecté, un encadré rappelle que
   **Miner** ne crée alors pas de carte à réviser. Le slide **Miner un mot**
   montre le survol d’un mot du sous-titre puis le bouton **Miner** et les choix de statut. Le slide **Créer une
   carte** montre une maquette annotée de l’écran de minage (correction au clic,
   sens, scène et `Q`, IA et `I`, `Ctrl+Entrée`). Le slide **Dans Anki** montre
   le recto et le verso d’une carte de compréhension (production orale
   facultative, `Q`, `W`, notation `&` `é` `"` `'`). L’écran final liste les
   raccourcis.

SubJap crée automatiquement les sous-decks
`日本語::Vocabulaire::Compréhension` et `日本語::Vocabulaire::Production`, ainsi
que son type de note `Migaku Memory`. Il ne faut pas les préparer manuellement.

Le premier passage par SubJap applique aussi le thème desktop sombre aux modèles
`Migaku Memory` et `Migaku Memory Import` lorsqu’ils existent. Cette mise à jour
ne modifie pas le contenu des notes. Après l’installation du template versionné,
SubJap préserve les ajouts effectués par d’autres extensions dans celui-ci,
notamment les balises realtime créées par HyperTTS. Le modèle
`Migaku Memory Import` est celui des cartes de compréhension importées depuis
Migaku.

SubJap ne génère pas l’audio du mot. Pour entendre le mot dans Anki, installer et
configurer HyperTTS sur le modèle `Migaku Memory`, avec `Lecture` comme source,
puis ajouter sa balise realtime au modèle. La procédure détaillée est dans
[`anki-card-formatting.md`](anki-card-formatting.md).

## Usage quotidien de SubJap

1. Ouvrir Anki, puis la vidéo dans Chrome. Les annotations pour malentendants
   du japonais (noms de locuteur, bruitages entre parenthèses ou crochets,
   comme `（看護師A）`) ne sont jamais affichées, copiées ni minées.
2. Dans la popup SubJap, choisir la langue secondaire : **Aucune**,
   **Français** ou **Anglais**. Le japonais reste toujours principal ; si la
   traduction choisie n’existe pas pour l’épisode, SubJap utilise automatiquement
   l’autre, sauf avec **Aucune**, qui désactive toute traduction secondaire.
3. Survoler un mot du sous-titre et cliquer sur **Miner**.
4. La fenêtre « Créer une carte » présente un aperçu du verso Anki. Cliquer sur
   le mot, la lecture, la phrase ou la traduction pour les corriger sur place.
   Chaque sens du dictionnaire est une pastille qui montre au plus trois
   traductions (`…` s’il en existe davantage, liste complète au survol). Seul le
   premier sens est retenu : un clic coche le sens de la scène ou en écarte un.
5. Facultatif : cliquer sur **Enrichir avec l’IA** (`I`) pour ajouter aux Notes
   la décomposition des kanjis en tuiles, les synonymes et une association.
   SubJap privilégie les exemples contenant des mots déjà connus, puis en
   apprentissage, puis présents dans Anki. Le sens d’un kanji, un exemple ou
   une phrase se corrige au clic ; le × au survol supprime un exemple, une tuile
   ou un paragraphe. **+ Ajouter une note** ouvre une note personnelle libre.
6. Écouter la phrase avec `Q`, puis envoyer la carte avec **Créer dans Anki**
   (`Ctrl+Entrée`). Pendant la saisie d’un champ, `Entrée` valide et `Échap`
   annule la modification ; `Échap` ne ferme jamais la fenêtre. En cas d’erreur
   Anki, utiliser **Réessayer Anki** : la carte locale n’est pas recréée.
7. Réviser les nouvelles cartes dans le deck
   `日本語::Vocabulaire::Compréhension` d’Anki.

### Expliquer une phrase

Quand une réplique résiste, appuyer sur `T` (ou **Expliquer la phrase** dans la
popover d’un mot) : la vidéo se met en pause et un panneau s’ouvre au-dessus du
sous-titre. L’IA y découpe la réplique sur deux niveaux : d’abord ses
propositions (principale, subordonnée, proposition qui qualifie un nom), avec
leur sens et leur rôle ; **Détailler** (ou un clic sur la ligne) déplie ses 文節 (un mot
avec ses particules et auxiliaires), chacun avec son sens et sa forme quand
elle n’est pas évidente. Une traduction suit. Voir la structure avant le
détail laisse le temps de deviner le rôle d’un bloc avant de le vérifier. Les sous-titres
voisins lui servent de contexte pour retrouver le sujet sous-entendu. Elle reprend en hiragana les
lectures que montre la popover (中 lu なか, pas ちゅう). `T`, `Échap` ou × ferment le
panneau et relancent la vidéo. Reprendre la lecture (espace) le laisse ouvert
jusqu’au sous-titre suivant, qui le ferme. Redemander la même réplique ne refait pas d’appel.
Chaque 文節 est souligné d’un trait blanc sous le sous-titre ; survoler une
ligne du panneau ou un mot du sous-titre éclaire le bloc correspondant des deux
côtés (toute la proposition pour une ligne de proposition). Pendant l’explication, survoler le sous-titre n’ouvre pas de popover ; cliquer sur un mot
remplace le panneau par sa popover, dont **Expliquer la phrase** ramène aussitôt
l’explication, avec **← Retour au mot** pour revenir à ce mot.

En minant ensuite un mot de cette réplique, la fenêtre « Créer une carte »
propose **Ajouter l’explication de la phrase**, cochée d’office. Sur la carte,
l’explication se déplie sous la scène avec **Voir l’explication de la phrase**
(après **Configurer les decks Anki** pour mettre le modèle à jour). Ses
instructions se modifient dans Options > Intelligence artificielle.

### Expliquer un mot

Quand c’est un mot précis qui résiste (souvent une conjugaison ou une
construction comme 〜きれない), appuyer sur `E` pendant que sa fiche est
ouverte (ou **Expliquer le mot**). La vidéo se met en pause et l’explication
remplace la fiche, dans le même panneau que celle de la phrase : l’unité
expliquée (le mot, ou la construction entière dont il fait partie, soulignée
dans le sous-titre), son sens ici, puis sa décomposition morceau par morceau.
L’IA reçoit le mot, sa réplique et les sous-titres voisins, et juge elle-même
ce qui mérite d’être expliqué. `E` ou `Échap` ferment le panneau et relancent
la vidéo, `T` passe à l’explication de la phrase, **← Retour au mot** rouvre la
fiche. Redemander le même mot ne refait pas d’appel. En minant ce mot, **Ajouter l’explication du
mot** est cochée d’office ; sur la carte, elle se déplie sous les définitions
avec **Voir l’explication du mot**.

Le bouton **Connu** marque le mot comme acquis. Sa flèche propose **Ignorer**.
Si le mot est ignoré, la flèche propose **Connu**. Cliquez sur le statut coché
pour retirer votre décision.

### Terminer les cartes déjà mises de côté

Le nombre de mots en attente s’affiche sur l’icône SubJap, sur fond vert dans
l’onglet dont l’audio est actif (« ON » quand il n’y en a aucun). Pour créer les
cartes, cliquer sur **Créer les N cartes mises de côté** dans la popup, ou
sur **Créer les cartes** dans le bandeau qui apparaît une fois au début de
chaque vidéo tant que des mots attendent. La vidéo se met en pause et la
fenêtre « Créer une carte » présente les mots un par un, du plus ancien au
plus récent (« Mot mis de côté · 2 / 7 »), avec `Q`, `I` et `Ctrl+Entrée`
comme d’habitude. **Passer** garde le mot pour la prochaine fois,
**Supprimer** le retire (il retrouve sa couleur) et ✕ arrête la session. Si
l’audio manque et que le mot vient de la vidéo affichée, la phrase est
réenregistrée comme pour **Miner** ; sinon la carte est créée sans audio.

Le compteur **Mots connus** inclut automatiquement les mots dont une carte
`Compréhension` dans `日本語` ou ses sous-decks a été étudiée, qu’elle soit
encore dans ses étapes d’apprentissage ou passée en Révision. Un oubli suivi de réapprentissage ne les
retire pas du compteur. Les mots tagués `KNOWN`, y compris dans
`Migaku Memory::Status`, restent connus ; chaque identité lexicale compte une
seule fois. Les anciens tags `UNKNOWN` ou `LEARNING` ne bloquent pas un mot
acquis. Les choix manuels dans SubJap et les mots ignorés restent prioritaires.
La synchronisation a lieu à l’activation de SubJap sur un lecteur, au retour sur l’onglet et
toutes les deux minutes, avec Anki ouvert. La popup seule ne la déclenche pas.

Pour certains noms en お ou ご, connaître la base avec la même lecture suffit.
Si votre note Migaku indique 話, lu はなし, avec le tag `KNOWN`, お話 apparaît
en blanc sans augmenter le compteur. Connaître 店 lu てん ne suffit pas pour
お店, lu おみせ. Sans lecture confirmée, les deux formes restent indépendantes.
Un statut, une carte Anki ou une mise de côté pour la forme complète reste
prioritaire. Pour apprendre お話 séparément, cliquez sur **✓ Connu** sur sa
fiche. 話 restera connu.

ありがとうございます et ありがとうございました peuvent reprendre le statut de ありがとう,
et おはようございます celui de おはよう. Pour お願いします, il faut avoir choisi
**Ignorer** sur お願い. Les expressions plus longues comme よろしくお願いします
et どうもありがとうございます restent indépendantes, même avec un espace.
La fiche indique la base utilisée. Cliquez sur **✓ Connu** ou **✓ Ignoré**
pour apprendre la formule séparément. Cette déduction ne crée ni mot connu
supplémentaire ni carte. Un statut, une carte ou une mise de côté de la formule
reste prioritaire.

### Choisir les mots à miner

Survolez un mot pour comparer **Anime** (sous-titres japonais de séries animées)
et **Conversation** (conversations quotidiennes du CEJC du NINJAL).
Le rang 1 désigne le mot le plus fréquent de chaque liste. Un tiret signifie
que le rang est indisponible. Si les deux manquent, la ligne disparaît.
Les classements sont les mêmes sur tous les lecteurs, même pour les mots connus.
Les deux classements regroupent les graphies et conjugaisons selon le lexème,
sa lecture et sa catégorie grammaticale. Ainsi, 捕れた et 撮った partagent le rang
de 取る, même si leurs fiches expliquent des sens différents. Anime donne plus de poids à un mot qui revient dans plusieurs séries qu’à un
mot aussi fréquent dans une seule. Pour les expressions sans rang propre,
la mention « Jiten » indique un rang de graphie issu du classement de Jiten.
Ce rang compte aussi pour la couleur.

Pour certains noms en お ou ご sans rang propre dans une liste, SubJap utilise
le rang du nom sans préfixe et l’indique entre parenthèses. Sur お話, par
exemple, « Conversation 120ᵉ (話) » donne le rang de 話. Ce rang compte pour
la couleur du sous-titre. Le mot à apprendre et à miner reste お話.

SubJap souligne le seul mot inconnu de la phrase en **vert** s’il est
fréquent dans les deux listes. Sinon, il le souligne en **bleu** s’il est
très fréquent dans au moins une liste. Les autres inconnus restent gris.

Dans la fenêtre SubJap, ouvrez **Affichage → Sélectivité du mining**.
**Équilibrée** est le réglage initial. Choisissez **Stricte** pour moins
de suggestions ou **Souple** pour davantage. Les seuils augmentent avec votre
nombre de mots connus. Par exemple, avec 2 000 mots connus en mode équilibré,
le vert demande deux rangs dans les 3 000 premiers. À défaut, un seul rang
dans les 1 500 premiers suffit pour le bleu. Changer de réglage laisse les
rangs et les cartes Anki intacts.

Anime est fourni avec l’extension. SubJap télécharge la liste Conversation
directement auprès du NINJAL une fois par profil sur chaque PC, puis la
réutilise hors ligne. Pendant le téléchargement ou en cas d’échec, Anime
peut déjà donner du bleu. Cliquez sur **Réessayer** dans la fenêtre SubJap
si les fréquences de conversation sont indisponibles. Retrouvez les sources
dans **Options → Données**.

### Indiquer les mots déjà connus

Pour ne pas partir de zéro, la dernière étape de l’assistant et la section
**Mots déjà connus** des Options (bouton **Trier les mots fréquents**)
proposent les mots de la liste de fréquence JPDB par lots de 20, un par
ligne, tous cochés. Décocher ceux qu’on ne connaît pas (le sens apparaît au
survol), puis **Valider et passer au lot suivant** : les mots cochés deviennent connus
comme avec **Connu**, les décochés restent à miner et ne sont plus
proposés. Particules, auxiliaires et interjections ne sont pas proposés. Les mots qui ont déjà un état ou une
carte Anki sont sautés, après une synchronisation Anki si Anki est ouvert.
SubJap reprend là où on s’était arrêté. Les graphies kana et kanji proposées
ensemble comptent pour un seul mot connu. Tant que
le compteur est sous 100 mots connus, la popup affiche un lien vers cette
section.

Pour regarder une vidéo sans SubJap, utiliser l’interrupteur en haut de la
popup. Désactivé, SubJap ne fait plus rien sur aucun site : pas d’overlay, pas
de raccourcis, sous-titres natifs inchangés. L’effet est immédiat dans les
onglets ouverts, sans rechargement, et l’icône affiche **OFF** jusqu’à la
réactivation.

Chaque profil de navigateur possède sa propre base locale. Pour garder des
vocabulaires distincts, utilisez des comptes de synchronisation différents
ou désactivez la synchronisation des extensions. Les états provenant d’Anki
dépendent de la collection accessible depuis chaque profil.

Le réglage **Phrases connues** (popup et Options) agit sur les phrases dont
tous les mots sont connus ou ignorés :

- **Tout afficher** : comportement normal ;
- **Masquer la traduction** : seul le japonais reste affiché ;
- **Tout masquer (écoute)** : japonais et traduction sont masqués, la vidéo
  continue. On écoute d’abord une phrase dont on connaît déjà tous les mots,
  pour entraîner l’oreille plutôt que la lecture. **S** la rejoue.

Une ligne masquée réapparaît au survol. **X** révèle la phrase courante par
étapes : le japonais d’abord, puis la traduction. Tout est à nouveau masqué au
changement de sous-titre.

Avec l’un des deux modes de masquage, l’interrupteur **Pause à la fin** (popup
et Options, désactivé par défaut) met la vidéo en pause juste avant la fin
d’une phrase masquée, pour vérifier ce qu’on a compris : **X** révèle, **S**
rejoue la phrase, qui s’arrête à nouveau à sa fin. **Q**, **S** et **D**
relancent la lecture depuis cette pause ; sinon Espace reprend. Pas de pause
quand X a déjà tout révélé, ni pour une phrase plus courte que le réglage
**À partir de N mots** affiché sous l’interrupteur (de 1 à 10, 3 par défaut ;
interjections, hésitations, particules et auxiliaires non comptés), ni
lorsque la fin du sous-titre n’est pas connue d’avance (sous-titres lus
uniquement à l’écran).
Une phrase masquée qui va s’arrêter porte un petit signe pause ⏸ dans le coin
de sa bande floutée ; sans ce signe, elle continue.

L’enrichissement utilise Gemini 3.5 Flash-Lite via le Worker Cloudflare configuré
pour SubJap. La phrase, le mot et une courte liste d’exemples familiers sont
envoyés à ce service pour générer la note. La clé Gemini reste côté serveur.
Si le Worker n’est pas configuré ou devient indisponible, le bouton affiche une
erreur sans empêcher le mining normal. Une régénération remplace uniquement le
bloc IA ; les Notes personnelles restent intactes.

Le prompt global se modifie depuis la page Options, dans la section
« Intelligence artificielle ». Les variables `{{targetWord}}`,
`{{targetReading}}`, `{{sentence}}`, `{{definitions}}` et
`{{kanjiCandidates}}` sont remplacées automatiquement pour chaque carte. Le
bouton « Restaurer le défaut » remet les instructions d’origine.

### Utiliser SubJap sur YouTube

1. Après compilation, recharger SubJap dans `chrome://extensions`, puis
   recharger les onglets YouTube déjà ouverts.
2. Ouvrir une vidéo classique possédant des sous-titres japonais. SubJap
   privilégie ceux du créateur et utilise les sous-titres automatiques japonais
   lorsqu’aucune piste du créateur n’est disponible. Il ne génère pas de
   transcription pour les vidéos sans piste japonaise.
3. Utiliser les mots interactifs, le dictionnaire et les raccourcis habituels
   **Q/S/D**, **C** et **X**. Les modes normal, cinéma et plein écran
   utilisent le même overlay ; celui-ci se suspend pendant les publicités.
4. Avant de miner avec l’audio, ouvrir la popup et cliquer sur
   **Activer** sur la ligne **Audio de l’onglet**, puis miner comme sur Netflix. Le titre et
   le lien de la vidéo sont conservés dans la carte.

La traduction FR/EN apparaît si une piste du créateur est disponible dans la
langue choisie, avec l’autre langue en repli. Le choix **Aucune** désactive les
sous-titres secondaires. Les pistes générées automatiquement et la traduction
automatique YouTube sont exclues des sous-titres secondaires.
Les réglages de masquage et la révélation avec **X** restent ceux de Netflix.
Une traduction locale
peut aussi être importée. Les Shorts, directs et lecteurs intégrés ne sont pas
inclus dans cette première version.

Si aucun texte SubJap n’apparaît malgré une piste japonaise, activer les
sous-titres dans le lecteur YouTube et sélectionner le japonais, puis recharger
la page si nécessaire. YouTube peut refuser le téléchargement d’une piste ;
dans ce cas, SubJap conserve l’accès aux sous-titres natifs.

### Importer des sous-titres locaux

1. Ouvrir une page web avec un lecteur vidéo HTML5 visible, puis la popup SubJap.
2. Dans **Pistes** de la popup, ouvrir **⋯** puis importer le fichier japonais
   sur la ligne **Japonais**. SubJap le traite comme du japonais pour l’overlay,
   la navigation et le mining.
3. Facultativement, importer une traduction sur la ligne **Traduction**.

Dans le volet **Décalage**, chaque piste a son propre décalage au centième de
seconde, qu’elle vienne d’un fichier ou du lecteur (Re:ANIME, Netflix, YouTube).
Une valeur positive l’affiche plus tard. Les boutons ajustent de 0,1 s.
Le décalage d’une piste du lecteur est mémorisé par vidéo, celui d’un fichier
avec le fichier.

**Lier les pistes** est mémorisé pour toutes les vidéos. Le champ commun
indique le décalage du japonais. Modifier sa valeur déplace la traduction
d’autant et conserve l’écart entre les pistes. Par exemple, avec +0,20 s et
−0,10 s, un clic sur +0,1 donne +0,30 s et 0,00 s. **↺ remet les deux
décalages à zéro** et efface donc l’écart. Pour ne réinitialiser qu’une
piste, désactive d’abord **Lier les pistes**.

Sur Netflix et YouTube, quand le japonais
vient du site, la première fois qu’une vidéo est lue, le
décalage de la traduction du lecteur est réglé automatiquement pour que ses
lignes commencent avec les lignes japonaises, sauf si tu l’as déjà modifié ;
la mention « Traduction synchronisée automatiquement » l’indique jusqu’à ce
que tu le changes toi-même. Dans les autres cas, c’est le japonais qui se cale
sur la traduction (voir plus bas). Sur
Netflix, le japonais lu seulement à l’écran (sans piste chargée) ne peut pas
être décalé.

Les fichiers SRT, VTT et ASS sont acceptés et mémorisés séparément pour chaque
vidéo : par identifiant de lecture Netflix ou YouTube, ou par adresse de page
sur les autres sites. Les anciennes traductions locales restent dans la piste
secondaire. Sur Netflix et YouTube, une piste locale remplace la piste native de
son rôle ; le choix **Aucune** masque la piste secondaire locale comme native.

Un fichier japonais local (importé ou installé depuis Jimaku) est synchronisé une
fois automatiquement sur la traduction native du lecteur (FR, sinon EN) : SubJap
compare les débuts de répliques et applique le décalage trouvé dès 0,25 s,
que le japonais soit en avance ou en retard, s’il ne fait aucun doute. La
traduction n’est alors jamais décalée automatiquement. Quand le fichier vient d’un autre montage
de l’épisode (générique d’une autre longueur, coupure), il est synchronisé par
parties, chacune avec son décalage. Un bandeau l’indique, avec **Annuler la
synchro** ; la popup le rappelle dans **Pistes** (« Synchronisé · Annuler ») et permet aussi de
l’annuler. Le décalage réglé à la main s’ajoute à cette synchronisation. Un fichier dont
le décalage a été réglé à la main avant toute synchronisation (y compris
↺) n’est jamais synchronisé.

Sur Re:ANIME, la piste japonaise du lecteur est synchronisée de la même façon
sur sa traduction (FR, sinon EN), une fois par piste : même recalage par
parties, même bandeau avec **Annuler la synchro**, même rappel « Synchronisé ·
Annuler » sous **Piste du lecteur**. Le décalage japonais réglé à la main
s’y ajoute ; réglé avant toute synchronisation (y compris ↺), la piste du
lecteur de cette vidéo n’est jamais synchronisée.

Une vidéo déjà vue dont la traduction avait été décalée automatiquement pour
suivre un japonais importé ou de Re:ANIME (règle précédente) est remesurée
une fois : ce décalage de traduction est retiré et le japonais se recale sur
la traduction.

Sur les autres sites, SubJap suit les fichiers locaux avec l’horloge du lecteur
HTML5 visible, y compris dans un lecteur intégré depuis un autre site. Il ne
peut pas prendre en charge un lecteur qui n’expose pas d’élément `<video>`
accessible.

Les lecteurs Artplayer (par exemple sur reanime.to) et Vidstack (par exemple
sur anizone.to) fournissent leurs propres
pistes : SubJap charge automatiquement le japonais (sans annotations pour
malentendants si possible) et la traduction FR, sinon EN, sans import. Les
raccourcis clavier fonctionnent après un clic dans le lecteur.

### Vidéo sans sous-titres japonais

Quand un lecteur Artplayer ne propose pas de piste japonaise, ou qu’un lecteur
Vidstack propose des sous-titres mais aucun en japonais, un bandeau
s’affiche une fois par vidéo en bas du lecteur pendant quelques secondes :
**Chercher sur Jimaku** ouvre la page Jimaku de l’anime (ou sa recherche) dans
un nouvel onglet, **Importer** charge directement un fichier japonais comme
piste principale. Sur Netflix, le même bandeau s’affiche pour les titres dont
la langue originale est le japonais (anime, dramas, films). Sur YouTube, rien
ne s’affiche sur la vidéo : la popup indique « Pas de sous-titres japonais »
dans **Sous-titres**, avec **Importer un fichier** ; sur un lecteur Artplayer
ou Vidstack et sur Netflix, elle propose aussi la recherche Jimaku.

Avec une clé API Jimaku (compte gratuit sur jimaku.cc, clé copiée depuis la
page de compte, puis collée dans les options SubJap, section **Sous-titres
japonais (Jimaku)**), SubJap installe tout seul les sous-titres japonais de
l’épisode sur les lecteurs Artplayer et Vidstack et sur Netflix. Sur Netflix, il retrouve
le titre, la saison et l’épisode d’après Netflix ; ailleurs, il retrouve l’anime grâce à la page
(identifiant AniList, sinon nom de la série ; l’épisode d’après l’adresse ou le
titre de la page, qui suivent les changements d’épisode sans rechargement), choisit le fichier de l’épisode
en préférant les sources web et en écartant les fichiers mêlant chinois et
japonais, et ouvre si besoin les archives ZIP de saison. Le fichier devient la
piste principale locale de la vidéo. Si ses horaires ne sont pas en phase avec
la traduction du lecteur (autre montage de l’épisode), SubJap essaie sans le
signaler les fichiers suivants de l’épisode (quatre au plus) et installe le
premier déjà en phase. Une traduction du lecteur en images (sous-titres
Blu-ray), illisible comme texte, sert alors de référence par ses horaires ;
restée affichée par le lecteur, elle passe sous le japonais de SubJap, qui
se tient à hauteur fixe au-dessus de ses lignes.
Sinon, il garde le fichier et le recale ; s’il ne
s’aligne pas du tout, il prend le premier qui s’aligne une fois recalé. Un
fichier choisi dans la popup n’est jamais remplacé. Le bandeau propose alors **Désinstaller**, et signale
quand d’autres fichiers de l’épisode sont proposés dans la popup : une piste désinstallée depuis le
bandeau n’est plus réinstallée automatiquement pour cette vidéo : le bandeau
« Pas de sous-titres japonais » et la popup proposent alors **Installer depuis
Jimaku**, qui relance l’installation automatique. Dans la popup, **Pistes**
affiche « Jimaku · 4 autres fichiers » sous le fichier japonais installé : la liste
des fichiers de l’épisode s’y déplie, l’actuel encadré, et un clic installe
celui choisi. Supprimée depuis la
popup, elle est réinstallée au prochain chargement de la page. Sans clé,
le bandeau propose **Installer automatiquement**, qui ouvre ce réglage.

### Vidéo Netflix sans traduction

Quand un titre Netflix en japonais n’a ni sous-titres français ni anglais, un
bandeau le signale. Avec une clé OpenSubtitles (compte gratuit sur
opensubtitles.com, clé créée dans **API consumers**, puis collée dans les
options SubJap, section **Traductions (OpenSubtitles)**), SubJap installe tout
seul la traduction de l’épisode, en français sinon en anglais (l’ordre suit la
préférence **Traduction**). Il préfère les fichiers tirés de Netflix ou d’une
autre plateforme de streaming, et écarte les traductions automatiques. Le
fichier devient la piste de traduction locale de la vidéo et se recale une
fois sur le japonais, dès 0,25 s d’écart dans un sens comme dans l’autre ; le bandeau le dit, avec **Annuler la synchro** et
**Désinstaller**. Une clé gratuite permet 5 téléchargements par jour : SubJap
n’en télécharge qu’un par épisode. Les autres fichiers de l’épisode restent
au choix dans **Pistes** (« OpenSubtitles · 3 autres fichiers »),
chacun comptant pour un téléchargement. Une traduction désinstallée depuis le
bandeau n’est plus réinstallée pour cette vidéo ; la popup propose alors
**Installer depuis OpenSubtitles**.

Quand Netflix n’a que l’anglais alors que le français est préféré, SubJap garde
l’anglais de Netflix ; la popup propose **Chercher en français**.

Quand un mot doit devenir disponible à l’oral, cliquer sur **Activer la
production orale** au verso. Sa carte sœur rejoint les
nouvelles cartes de `日本語::Vocabulaire::Production` dès qu’Anki n’affiche plus
de révision (Chrome doit être ouvert avec l’extension). Cliquer sur le parent
`日本語::Vocabulaire` pour une session commune, ou sur `Production` seule
lorsqu’il est possible de répondre à voix haute.

Un mot mis de côté, marqué `LEARNING` ou déjà
présent dans Anki mais pas encore acquis compte comme inconnu : il empêche la
coloration. Les autres inconnus sont seulement grisés, si bien que le blanc se
lit comme « compris » ; `KNOWN` et `IGNORED` sont blancs sans trait. Un mot
**en cours** — connu grâce à une carte `Compréhension` en apprentissage,
en réapprentissage ou en révision selon le mode choisi — reste blanc avec un
fin pointillé, pour le remarquer en contexte ; il compte comme connu et
n’empêche pas la coloration. Les mots tagués `KNOWN` ou marqués **Connu**
dans SubJap restent sans pointillé. Celui-ci se
désactive dans les Options, **Affichage des sous-titres** → **Pointiller les
mots en cours**. En **Seuil fixe**, le pointillé disparaît au seuil choisi
(14, 21, 30, 45, 60 ou 90 jours, par défaut 60). Le [mode adaptatif](rencontres.md#mode-adaptatif)
est facultatif et propre au profil du navigateur. De 45 à 89 jours de révision,
il tient compte des rencontres. Dès 90 jours, le pointillé disparaît même
sans rencontre. La prochaine synchronisation réussie avec Anki
applique ce changement. Les [rencontres en immersion](rencontres.md) sont
comptées localement, même si le pointillé est désactivé. Elles ne changent
ni le statut du mot ni la programmation Anki. Dans **Options → Données**,
vous pouvez [exporter les statistiques et activer le rappel du premier bilan](rencontres.md#premier-bilan)
pour ce profil uniquement.

La fiche du mot conserve les rangs disponibles et signale les
cartes existantes par « Déjà miné », avec leur nombre en cas de doublon.

### Utiliser SubJap sur plusieurs PC

Les décisions **Connu** et **Ignorer**, la progression de **Trier les mots
fréquents** et les réglages d’affichage suivent le compte Google de Chrome :
il suffit d’être connecté au même compte sur chaque PC, avec la
synchronisation des extensions activée. Les mots déjà marqués sur chaque PC
avant cette fonction sont fusionnés ; en cas de désaccord, la décision la plus
récente l’emporte. Un changement arrive sur l’autre PC en quelques secondes à
quelques minutes. Les états venus d’Anki n’ont pas besoin d’être partagés :
chaque PC les relit dans Anki (synchronisé par AnkiWeb). Les cartes « Plus
tard », les clés Jimaku et OpenSubtitles et les instructions IA restent propres à chaque PC.

Options → **Données** → **Synchronisation entre PC** indique le nombre de mots
partagés et l’espace utilisé (environ quelques milliers de mots au total).
**Réinitialiser ce PC** efface les données de ce PC puis récupère celles du
compte ; **Tout effacer, y compris dans mon compte Google** les efface aussi
sur les autres PC.

### Mettre à jour SubJap

Quand une nouvelle version est publiée, la popup affiche **Mise à jour
disponible** ; le bandeau se déplie pour lister les nouveautés. Cliquer sur
**Mettre à jour** : la popup affiche l’étape en cours, peut être fermée, et
SubJap se recharge tout seul à la fin. Recharger ensuite les onglets vidéo déjà
ouverts. À l’ouverture suivante, la popup présente les **Nouveautés de cette
version** jusqu’au clic sur **OK**. Sans le bouton, dans le dépôt Git de
SubJap, double-cliquer sur `mettre-a-jour.cmd` sous Windows ou lancer
`bash scripts/update.sh` sous Linux, puis cliquer sur **Recharger** dans
`chrome://extensions`. Pour une ancienne installation Linux, suivre d’abord
la [procédure d’installation](../README.md#installation-en-une-ligne-linux).

## Piloter les couleurs depuis Anki

Ajouter à une note l’un des tags exacts `KNOWN`, `IGNORED`, `UNKNOWN` ou
`LEARNING`. SubJap les lit dans tous les decks si la note possède un champ
`Mot`. La synchronisation est automatique ; pour la forcer, ouvrir les options
SubJap et cliquer sur **Synchroniser maintenant**.

Une décision prise manuellement dans SubJap (**Connu**, **Ignorer**) reste
prioritaire sur Anki. La retirer (en cliquant à nouveau sur **✓ Connu** ou **✓ Ignoré**) rend la main à
Anki : un mot appris plus tard dans Anki redevient connu. Si une
couleur ne change pas, vérifier le tag, le champ `Mot`, AnkiConnect, puis relancer
la synchronisation.

Lorsque l’extension est mise à jour ou rechargée pendant qu’un onglet Netflix
reste ouvert, cet onglet ne peut plus joindre le nouveau service worker. SubJap
laisse alors les mots en blanc, désactive temporairement leurs actions et affiche
un message avec un bouton **Recharger**. Le rechargement de Netflix reconnecte
l’overlay sans modifier les états de vocabulaire.
