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
  techniques ajustables. Il n’y a pas encore de tableau de bord.

## Plan pédagogique à terme

1. Observer plusieurs semaines à seuil stable. Distinguer les mots déjà
   étudiés au démarrage des nouvelles acquisitions pour éviter de confondre
   absence d’historique et absence d’expérience. Comparer les jours,
   contextes et rencontres guidées dans les phrases avec inconnu.
2. Examiner séparément le bénéfice du signal dans ces phrases et dans
   celles qui sont lues spontanément. Mesurer la densité et les répétitions
   par épisode sur un échantillon avant de changer la règle.
3. Expérimenter un retrait progressif dans les phrases connues, puis plus
   tard dans les phrases avec inconnu. Tester 10 contextes sur 5 jours comme
   hypothèse, sans en faire une preuve de maîtrise. Prévoir une réactivation
   après oubli et une période de démarrage pour les anciens mots.
4. Comparer à seuil fixe la reconnaissance sans indice dans des répliques
   inédites, le rappel différé et la compréhension générale. N’intégrer
   la stabilité FSRS que si elle améliore cette décision. Conserver un mode
   à seuil fixe pour les profils qui lisent différemment.
