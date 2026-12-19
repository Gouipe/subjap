# Nouveautés de SubJap

La popup de l'extension lit ce fichier : chaque ligne commençant par « - » sous
une catégorie est une nouveauté. Une ligne par changement, écrite pour la
personne qui utilise l'extension. Ne pas reformuler une ligne déjà publiée :
elle serait annoncée à nouveau.

## 2026-12-19

### Fonctionnalités

- Avec S, la deuxième réécoute ralentit à 0,85×. La popup permet de ralentir une fois sur deux ou jamais.

### Corrections

- La popup ne se décale plus quand la barre de défilement apparaît.
- Quand les pistes sont liées, ↺ remet les deux décalages à zéro.
- La popup reconnaît l’audio déjà actif sur l’onglet et ne propose plus de le réactiver.

### Refonte

- Pistes et Décalage ont chacun leur volet dans la popup. Un réglage commun préserve l’écart entre les pistes liées.
- La popup regroupe les réglages par usage et met en évidence les volets ouverts.
- La fiche affiche le mot et ses définitions en plus grand et réserve le bouton « Miner » vermillon aux mots i+1 à découvrir.
- La flèche de « Connu » donne accès à « Ignorer ». Le bouton « Plus tard » disparaît de la fiche.

## 2026-12-18

### Fonctionnalités

- Les noms vérifiés en お ou ご apparaissent en blanc si le nom simple est connu ou ignoré, sauf si sa lecture est incompatible.
- Les expressions dont tous les mots sont connus ou ignorés apparaissent en blanc et ne bloquent plus le masquage des phrases connues.
- Gemini Helium explique les phrases et les mots et enrichit les cartes Anki.

## 2026-12-14

### Corrections

- La traduction anglaise et la fréquence aident à choisir la lecture, comme かい pour 階 (« floor »).
- 見たくねえ et les autres formes en たくねえ se lisent en un clic avec la négation du souhait.
- Après un auxiliaire en て, la fiche distingue la condition de l’obligation en なきゃ, comme dans 持ってなきゃいけない.
- Connaître 懸かる ou 架かる ne suffit plus à faire apparaître かかる en blanc dans une question de durée.

### Fonctionnalités

- Dans la fiche d’un mot, changez sa lecture pour adapter les sens, les fréquences et la carte Anki à cette réplique.
- En début de phrase ou après une pause, っていうか et というか se consultent en un clic et partagent le même statut.
- Un clic suffit pour どうでもいい, どうやら, それなのに et いくらなんでも. とは限らない indique une négation partielle.
- La fiche indique quand une formule polie comme ありがとうございます reprend le statut de sa base. Vous pouvez l’apprendre séparément.
- SubJap reconnaît certains noms en お ou ご si vous connaissez déjà leur base.

## 2026-12-13

### Corrections

- Les expressions comme もしかして retrouvent leur statut connu ou ignoré quand leur graphie identifie une seule entrée du dictionnaire.
- Dans おいでよ, la fiche d’invitation porte sur おいで seul.

### Fonctionnalités

- SubJap reconnaît davantage de tournures comme こういう et ごめんなさい, et indique la possibilité dans かもしれない.
- Dans Options → Dictionnaire, choisissez « Complet » puis « Réinstaller » pour obtenir plus de définitions.
- Comparez les fréquences Anime et Conversation et ajustez la sélectivité du mining.

## 2026-11-24

### Fonctionnalités

- « Expliquer la phrase » et « Expliquer le mot » détaillent les formations grammaticales utiles, comme うまい → うま + そう.

## 2026-11-22

### Fonctionnalités

- Touche T ou « Expliquer la phrase » : l’IA découpe la réplique en blocs logiques expliqués et la traduit ; l’explication peut s’ajouter à la carte Anki.
- « Expliquer la phrase » découpe d’abord la réplique en propositions, à détailler une par une.
- Touche E ou « Expliquer le mot » : l’IA explique la forme du mot dans la phrase.

### Corrections

- La fiche d’un mot indique s’il est déjà miné.
- La fiche d’un mot est plus lisible.
- Un mot en kana n’affiche plus sa lecture en double.
- « Miner » reste orange quand l’audio de l’onglet est coupé.
- Un verbe au souhait négatif (出たくない, 行きたくなかった) forme un seul mot cliquable.
- La décomposition d’un mot conjugué montre sa terminaison d’un seul bloc avec son sens (行か + なかった : négation, passé).
- Sur Re:ANIME, la touche C copie le sous-titre japonais au lieu de masquer les sous-titres du lecteur.
- Sur Re:ANIME, espace met en pause ou relance la vidéo même après un clic dans SubJap.

## 2026-11-20

### Corrections

- Les verbes comme 信じろ ou 感じた affichent et minent 信じる et 感じる, et non plus leur forme littéraire 信ずる et 感ずる.
- Un verbe au potentiel (動けない, 勝てる) affiche et mine son verbe de base (動く, 勝つ), avec sa lecture et ses définitions, et la popup précise qu’il s’agit du potentiel.
- Les adjectifs littéraires comme 弱き ou 強き affichent leur forme moderne 弱い et 強い.
- Les cris comme ううっ, ぐうっ ou おっ sont ignorés par défaut, comme えっ, et n’affichent plus la définition d’un autre mot (植う, 伯父).
- いけない affiche sa propre définition (« mal, il ne faut pas ») au lieu de celle de 行く, et いける seul celle de « ça marche ».

## 2026-11-19

### Fonctionnalités

- « Miner » est grisé tant que l’audio de l’onglet n’est pas activé, et le raccourci Alt+Maj+A l’active depuis la vidéo.

### Corrections

- Un mot passe en gris dès que sa carte est créée dans Anki, sans attendre la synchronisation suivante.

## 2026-11-17

### Fonctionnalités

- Les expressions courantes comme 空気を読む, 気にする ou 手を出す sont reconnues dans les sous-titres, même conjuguées (空気を読めない) ou sans leur particule (空気読めない) : un seul mot cliquable avec sa définition, son statut et sa carte Anki, quel que soit le dictionnaire installé.
- Des mots courants que le découpage coupait en deux forment un seul mot avec leur définition : 実は, まずは, 時には, ちなみに, 一気に ou 申し訳ない, même conjugués (申し訳なかった) ou polis (申し訳ありません).

### Corrections

- Les ordres en なさい restent attachés à leur verbe : 従いなさい ou la forme orale 食べな forment un seul mot, rattaché à 従う ou 食べる.
- La fréquence des mots est plus juste : les mots courants écrits en kana (いる, こと, できる, きれい, みつける) ne passent plus pour rares ni pour moins fréquents qu'en kanji, 信じる et 感じる conjugués ont enfin un rang, et un mot en kanji est classé selon sa lecture (未だ lu いまだ n'est plus classé comme まだ).
- Le tri des mots déjà connus ne propose plus un mot une seconde fois sous une autre forme : 居る après いる, ou テレビ, コーヒー et 君 déjà marqués connus pendant une vidéo.

## 2026-11-14

### Fonctionnalités

- AniZone (anizone.to, lecteur Vidstack) fonctionne comme Re:ANIME : japonais et traduction du site chargés tout seuls, sous-titres du lecteur masqués, et japonais installé depuis Jimaku quand le site n'en propose pas.

## 2026-11-13

### Corrections

- La fréquence des mots vient d'une liste fiable (JPDB) : les verbes et adjectifs courants comme 見る, 起こす ou いい sont enfin classés parmi les mots fréquents. Le tri des mots déjà connus repart du début pour les proposer.
- Les messages affichés sur la vidéo disparaissent au bout de 6 secondes au lieu de 12.

## 2026-11-11

### Fonctionnalités

- Sur Netflix, une vidéo japonaise sans sous-titres japonais les installe depuis Jimaku, comme sur Re:ANIME.
- Sur Netflix, une vidéo japonaise sans traduction française ni anglaise en installe une depuis OpenSubtitles, avec une clé gratuite à saisir dans Options › Traductions.
- Sur Re:ANIME, les sous-titres japonais du site se recalent automatiquement sur la traduction, comme ceux de Jimaku, même quand l'épisode est monté différemment.

### Corrections

- Le pointillé sous les mots en cours d'apprentissage reste visible sur une image claire.
- Un japonais Jimaku ou Re:ANIME légèrement en retard sur la traduction est désormais avancé sur elle, au lieu de retarder la traduction ; une traduction OpenSubtitles légèrement en avance est de même recalée sur le japonais.

## 2026-11-10

### Corrections

- Sur Re:ANIME, la touche C copie de nouveau le sous-titre japonais.

## 2026-11-09

### Corrections

- Sécurité renforcée : un site ou un fichier de sous-titres piégé ne peut plus glisser de code dans vos cartes Anki ni déclencher les actions réservées à la popup et aux Options.
- Sur les lecteurs intégrés (Re:ANIME), le plein écran occupe de nouveau tout l'écran quand on change d'épisode après une mise à jour de SubJap.

## 2026-11-06

### Fonctionnalités

- Vos mots Connu/Ignorer, le tri des mots fréquents et l'affichage se synchronisent entre vos PC via votre compte Google ; les mots déjà marqués sont conservés.
- Options › Données : « Réinitialiser ce PC » récupère vos décisions depuis le compte Google, « Tout effacer » les efface aussi sur vos autres PC.
- La popup signale quand une mise à jour est disponible et présente les nouveautés après chaque mise à jour.
- Mise à jour en un double-clic avec `mettre-a-jour.cmd`, à la racine du dossier de SubJap.
- Bouton « Mettre à jour » dans la popup : SubJap se met à jour et se recharge tout seul.
- Installation en une ligne PowerShell, Git et Node.js compris (voir le README).
- Réglage « Pause à la fin » : la vidéo s'arrête à la fin d'une phrase connue masquée ; X la révèle, S la rejoue.
- « Pause à la fin » : choisissez à partir de combien de mots (1 à 10) une phrase masquée s'arrête, dans la popup ou les Options.
- Un petit signe pause dans le coin d'une phrase floutée annonce que la vidéo s'arrêtera à sa fin.
- Les noms de locuteurs et les bruitages entre parenthèses n'apparaissent plus dans les sous-titres japonais.

### Corrections

- La popup repère une nouvelle version en 10 minutes au plus, au lieu d'une heure.
- Le premier mot mis de côté juste après l'activation de l'audio de l'onglet est bien enregistré avec sa phrase.
- La fenêtre de minage et la popover de mot gardent leurs barres de défilement, quel que soit le site.

### Refonte

- Popup réorganisée : les cartes mises de côté en tête, l'interrupteur dans l'en-tête, pistes et décalages regroupés.
- Options en sections classées par usage, avec un sommaire qui suit la lecture.
- Popover de mot : Miner et Plus tard en premier, états Connu et Ignoré plus lisibles.

## 2026-11-05

### Fonctionnalités

- Phrases connues masquées : la couche suivante est floutée sur une bande sombre au lieu d'être effacée.

### Corrections

- Re:ANIME : le japonais ne recouvre plus les sous-titres anglais des épisodes Blu-ray.
