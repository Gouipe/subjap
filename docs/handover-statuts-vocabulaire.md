# Relire la récupération des statuts de vocabulaire

> Note historique. Pour le fonctionnement actuel, voir [la conservation des décisions](architecture.md#conservation-des-décisions).

## Contexte du 20 décembre 2026

Des mots déjà connus ou ignorés réapparaissent dans les sous-titres. Comparer
avec `45ed27e`, premier correctif qui générait 748 groupes depuis JPDB et
Jiten. La nouvelle version supprime le générateur et sa table. Elle construit
les rapprochements à partir des graphies présentes chez l’apprenant. Le
changement porte sur la consultation. Il n’y a aucune migration des données.

La phrase à reproduire est **おまえもでかけなったなぁ**. Deux causes différentes
peuvent donner le même gris.

- Un import sous お前 échappait à la recherche de 御前 et おまえ. La nouvelle
  recherche retrouve お前 même au premier sous-titre. La seconde capture
  montrait déjà おまえ en blanc avec le premier correctif.
- UniDic analysait でかけ comme 出掛ける. La traduction et la construction
  devant なる suggèrent でかい. Dans `src/tokenizer/cue.ts`, le premier
  correctif essaie la forme en く sur le même segment et exige un adjectif
  en forme connective. Il garde le texte et la lecture en け. Cette
  heuristique reste à relire. 一緒にでかけた doit conserver le verbe.
- La seconde capture montre l’adjectif en vert. La consultation locale en
  lecture seule et une recherche dans le champ Mot via AnkiConnect n’ont
  pas retrouvé de marquage pour でかい et ses variantes courantes. Une
  recherche témoin a retrouvé お前. Cela ne renseigne pas sur un éventuel
  état antérieur. Ne pas transférer la connaissance de 出かける ou 大きい
  à でかい. On masquerait un mot potentiellement nouveau pour l’apprenant.

## Chemin à suivre dans le code

1. `src/core/types.ts` définit les clés et alias existants, dont les
   exceptions JMdict. `src/tokenizer/vocabulary.ts` ajoute des candidats
   pour les mots simples. L’analyse isolée doit fournir un seul token en
   forme de dictionnaire. La clé de vocabulaire, la lecture de base et
   la catégorie doivent concorder. L’ordre des kanji est contrôlé. Un
   import en kana seul ne suffit pas pour rapprocher des kanji homophones.
2. `src/background/known-triage.ts` lit les clés de wordStates et ankiWords.
   Le tri réutilise les analyses, relit les clés présentes à chaque lot
   et évite les doublons dans le lot. Il charge UniDic à la demande dans
   le service worker. Si le chargement échoue, il garde la recherche initiale.
3. `src/content/index.ts` demande ces clés par word:spellings dès qu’UniDic
   est prêt. L’index est construit par tranches dans le content script et
   invalidé par reloadWordStates. Les alias alimentent word:getBatch et
   word:unset. Seules les clés sont transférées pour construire l’index.
4. `src/background/service-worker.ts` donne priorité au manuel, puis au
   marquage manuel le plus récent, puis à la priorité habituelle des
   statuts. La lecture et la réconciliation Anki partagent une transaction
   pour éviter un écrasement concurrent. Les imports restent identifiables
   par leur graphie source. Leur retrait reste géré par anki-known.ts.

## Vérifications et limites

- Node 22, `npm.cmd test -- segmentation` (210 tests),
  `npm.cmd test -- --maxWorkers=3 --minWorkers=1` (721 tests) et
  `npx.cmd --no-install tsc --noEmit` réussis. Node 20.10 local ne chargeait
  pas une dépendance ESM de jsdom. Pas d’automatisation du navigateur.
- Audit ponctuel en mémoire des clés locales, sans export du vocabulaire.
  Les 2 792 graphies distinctes restent accessibles par leur forme
  d’origine. Ce contrôle vérifie la conservation des clés, pas le statut
  final de chaque emploi. Comparaison des candidats de 408 unités du corpus
  de segmentation avec la table de 45ed27e, sans perte de clé présente.
  L’audit ne reproduit ni les caches de lecture ni les composés du pack installé.
- Sur les formes isolées, 13 groupes supplémentaires réunissaient des
  statuts différents par rapport à la recherche directe sans index.
  Aucune fusion en base. Examiner notamment les arbitrages connu/ignoré,
  le retrait manuel de plusieurs alias et le compteur de known-count.ts,
  qui conserve son propre regroupement par rang.
- Huit entrées de l’ancienne table présentes localement étaient des
  potentiels, par exemple 話せる. Leur lecture brute diffère de la lecture
  normalisée par convert.ts. Elles ne sont pas ajoutées comme alias
  généraux du verbe de base. Préserver la distinction いける et 行く.

## Priorités de relecture

1. Contrôler les homographes. Les caches du content script utilisent encore
   la clé seule et réunissent les alias observés pour cette clé. Vérifier
   御前 lu ごぜん après おまえ dans la même session, ainsi que l’effet de
   word:unset. Une identité persistée incluant lecture et catégorie
   demanderait une stratégie pour les anciens imports sans lecture.
2. Vérifier en conditions réelles le démarrage du tri MV3 et le premier
   sous-titre sur Re:ANIME. L’indexation locale seule a pris environ
   0,3 seconde sous Node. Mesurer aussi la mémoire et le coût après synchro.
   Pour automatiser le navigateur, attendre une demande explicite.
3. Si un autre mot réapparaît, relever la phrase, la graphie, le lemme,
   les candidats consultés et la source du statut avant de le remarquer.
   Distinguer une mauvaise segmentation, une graphie absente, un conflit
   de sources et une suppression effective. Les expressions multi-tokens
   restent du ressort de l’arbitrage JMdict. Ajouter les régressions
   confirmées au corpus et aux tests existants.
