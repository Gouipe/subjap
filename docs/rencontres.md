# Rencontres en immersion

## Ce que SubJap mesure aujourd’hui

La collecte commence après la première synchronisation Anki réussie avec
cette version. Aucun historique antérieur n’est reconstitué. Le pointillé
dépend toujours du réglage et de la carte de compréhension. Les compteurs
ne modifient ni les acquis, ni le mining, ni les révisions.

Une réplique correspond à une unité de sous-titres japonais affichée, même
sur plusieurs lignes. SubJap reprend la décision lexicale visible et la clé
Anki correspondante. Seuls les mots connus associés à une carte de
compréhension étudiée du paquet 日本語 sont suivis. Une carte de production,
un tag seul, une variante non confirmée ou une note non étudiée ne suffisent pas.

| Réplique | Mot pointillé | Mot sans pointillé |
|---|---|---|
| Tous les mots sont connus ou ignorés | Rencontre guidée (`knownDotted`) | Rencontre autonome probable (`knownPlain`) |
| Au moins un mot reste à apprendre | Rencontre guidée (`mixedDotted`) | Exposition seule (`mixedPlain`) |

Le total probable additionne les trois premiers compteurs. Cette règle
reflète l’habitude de regarder les pointillés même dans une phrase délaissée.
Elle ne prouve ni le regard, ni le rappel du sens, ni la compréhension.
Un pointillé désactivé ne compte jamais comme un indice vu.

## Mode adaptatif

Dans **Options → Affichage des sous-titres → Mode du pointillé**, le choix
**Adaptatif (expérimental)** est propre au profil local. Il conserve le
réglage du mode fixe pour le retour à ce mode. Le mode fixe reste la valeur
par défaut, avec un seuil initial de 60 jours.

Pour une carte de compréhension éligible, la règle est identique dans
toutes les phrases. On utilise l’intervalle Anki actuel et les rencontres
probables déjà enregistrées, sans attendre le bilan de la popup.

| Carte | Pointillé |
|---|---|
| Apprentissage ou réapprentissage | Oui |
| Révision à moins de 45 jours | Oui, même si les deux objectifs sont atteints |
| Révision de 45 à 89 jours inclus | Retrait seulement à partir de 10 répliques distinctes **et** 5 jours distincts |
| Révision à partir de 90 jours | Non, même sans rencontre |

Les deux compteurs sont cumulatifs. Les jours ne doivent pas être consécutifs.
Une même réplique revue un autre jour peut ajouter un jour sans ajouter de
contexte. Une simple exposition ne fait progresser aucun des deux objectifs.
Le plafond limite les signalements au démarrage, au prix d’écarter aussi des
mots stables dans Anki encore jamais rencontrés en immersion.

La synchronisation Anki réévalue le pointillé, y compris si un oubli raccourcit
l’intervalle. Elle ne remet pas les rencontres à zéro. En mode adaptatif,
une requête Anki supplémentaire cible les cartes de 45 à 89 jours, puis une
lecture groupée récupère leurs compteurs. Le rendu ne fait aucune lecture
supplémentaire. L’export indique le mode actuel dans `currentOptions.adaptiveDots`.

## Filtrage et coût

- L’overlay observe uniquement les répliques déjà analysées contenant un mot
  suivi. Il faut au moins 350 ms consécutives dans un onglet visible avec
  au moins la moitié de la ligne dans la zone visible. Une ligne floutée
  doit être révélée par X ou par survol. Une pause peut donc compter.
  Le préchargement et le rendu provisoire sont exclus.
- Un mot répété dans une réplique compte une fois. Une même réplique
  normalisée pour le même mot est dédoublonnée pendant 10 minutes parmi
  les 32 derniers contextes. Une exposition seule peut être reclassée en
  rencontre si un indice apparaît ensuite. Les rendus très courts ou
  fréquemment remplacés peuvent être sous-comptés.
- Un seul message et une transaction IndexedDB par réplique admissible.
  Aucune seconde tokenisation, interrogation périodique ou lecture de
  l’historique complet. Les observateurs sont retirés au changement de rendu.
- La table locale `encounters` contient une ligne par clé. Elle conserve les
  quatre compteurs, les jours locaux distincts et la date de dernière rencontre
  probable, ainsi que les premières 64 empreintes distinctes de répliques et
  de sessions pour les rencontres probables. Ces deux mesures de diversité
  plafonnent à 64. Une session, quand la piste en fournit une, ne garantit
  pas un épisode distinct. Ni le texte des répliques ni les URL ne sont
  conservés par ce compteur. Les empreintes servent à comparer les contextes.
- Aucune synchronisation de ces données entre appareils. La réinitialisation
  locale les efface. Les limites temporelles et de stockage sont des choix
  techniques ajustables.

## Premier bilan

Dans **Options → Données**, le rappel est désactivé par défaut et propre au
profil local du navigateur. Il ne suit pas le compte synchronisé. Deux
personnes utilisant le même profil partagent les mêmes réglages et compteurs.

La popup vérifie les quatre objectifs à son ouverture si SubJap est actif et
le rappel activé. Ce sont des repères pour commencer une analyse, sans
garantie de maîtrise ni changement automatique du pointillé.

- 750 rencontres pointillées (somme de `knownDotted` et `mixedDotted`).
- 100 mots distincts ayant été pointillés au moins une fois.
- 14 jours locaux distincts avec au moins une rencontre probable, guidée ou autonome.
- 150 rencontres pointillées dans une réplique avec un mot à apprendre (`mixedDotted`).

**Plus tard** reporte le rappel de sept jours, sans suspendre la collecte.
**Exporter les données** lance le téléchargement d’un JSON local. Dès que
les quatre objectifs sont atteints, lancer l’export désactive le rappel,
même si le téléchargement est ensuite annulé. On peut le réactiver ou
réexporter à tout moment dans les options. Un export anticipé garde le
rappel actif et aucun export ne remet les compteurs à zéro.

Le fichier inclut les mots japonais, les compteurs par catégorie et par mot,
les nombres de jours, de contextes et de sessions, les objectifs et leur
progression, la date d’export et le réglage actuel du pointillé. Ce réglage
a pu varier durant la collecte. Le fichier ne contient ni répliques, ni
empreintes, ni historique daté des visionnages. Rien n’est envoyé automatiquement.

La ligne locale `settings.immersionProgress` cumule les totaux dans la
transaction de la réplique. Les versions antérieures conservaient uniquement
le dernier jour et le nombre de jours de chaque mot. Pour le passé, on
retient le plus grand des deux minima vérifiables (nombre de dates distinctes
retrouvées ou plus grand nombre de jours d’un mot). Le premier rappel peut
donc arriver un peu tard.

## Plan pédagogique à terme

1. Observer plusieurs semaines à seuil stable. Distinguer les mots déjà
   étudiés au démarrage des nouvelles acquisitions pour éviter de confondre
   absence d’historique et absence d’expérience. Comparer les jours,
   contextes et rencontres guidées dans les phrases avec inconnu.
2. Examiner séparément le bénéfice du signal dans ces phrases et dans
   celles qui sont lues spontanément. Mesurer la densité et les répétitions
   par épisode sur un échantillon avant de changer la règle.
3. Évaluer la règle commune des 10 contextes sur 5 jours et le plafond
   de 90 jours. Ces seuils expérimentaux ne prouvent pas la maîtrise.
4. Comparer à seuil fixe la reconnaissance sans indice dans des répliques
   inédites, le rappel différé et la compréhension générale. N’intégrer
   la stabilité FSRS que si elle améliore cette décision. Conserver un mode
   à seuil fixe pour les profils qui lisent différemment.
