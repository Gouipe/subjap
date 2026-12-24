# SubJap

Extension Chrome et Edge pour apprendre le japonais à partir des sous-titres
de vidéos. Elle affiche des sous-titres interactifs et permet d’envoyer des
cartes de vocabulaire dans Anki.

## Première installation

### Installation en une ligne (Windows)

1. Ouvrir PowerShell : touche Windows, taper `PowerShell`, puis Entrée.
2. Coller cette ligne, puis appuyer sur Entrée :

   ```powershell
   irm https://raw.githubusercontent.com/Gouipe/subjap/master/scripts/install.ps1 | iex
   ```

Le script installe Git et Node.js s’ils manquent (Windows peut demander une
autorisation), télécharge SubJap dans `C:\Users\<nom>\SubJap` et le compile. Il
propose de saisir l’adresse d’un Worker IA, facultative. Il ouvre ensuite le
dossier `dist` et copie `chrome://extensions` dans le presse-papiers : coller
cette adresse dans un nouvel onglet, activer le **Mode développeur**, puis
**Charger l’extension non empaquetée** et choisir ce dossier `dist`. Relancer
la même ligne sur un PC déjà équipé met SubJap à jour.

Il reste à configurer Anki (voir plus bas). Les sections suivantes décrivent
l’installation manuelle.

### Installation en une ligne (Linux)

Depuis un terminal avec Bash et curl, sous le compte qui utilise le navigateur,
sans lancer le script avec sudo :

```bash
curl -fsSL https://raw.githubusercontent.com/Gouipe/subjap/master/scripts/install.sh | bash
```

Le script propose d’installer les outils manquants avec apt, dnf ou pacman.
Seule cette étape demande confirmation et utilise sudo. Si le gestionnaire
n’est pas pris en charge ou si sa version de Node.js est trop ancienne,
installer Git, Node.js LTS (18 minimum) et npm, puis relancer la commande.

Saisir l’adresse du Worker IA ou appuyer sur Entrée pour continuer sans IA.
Le script compile SubJap dans `~/SubJap`, enregistre le programme de mise à
jour et ouvre le dossier `dist` si possible. Dans `chrome://extensions` ou
`edge://extensions`, activer le **Mode développeur**, puis **Charger l’extension
non empaquetée** et sélectionner `~/SubJap/dist`. Configurer ensuite Anki.

**Installation Linux existante** — relancer cette même commande une fois
pour activer le bouton de mise à jour. Elle conserve le fichier `.env.local`.
Pour un clone Git situé ailleurs, définir d’abord
`export SUBJAP_DIR="/chemin/vers/SubJap"`. Si le dossier est déjà chargé,
cliquer sur **Recharger** dans la page des extensions, sans supprimer SubJap.

### Prérequis

- Chrome ou Edge sur ordinateur ;
- Git, Node.js et npm pour compiler l’extension depuis le dépôt (installés par
  le script en une ligne s’ils manquent) ;
- Anki Desktop et le module [AnkiConnect](https://ankiweb.net/shared/info/2055492159)
  pour envoyer des cartes ;
- [HyperTTS](https://ankiweb.net/shared/info/111623432) dans Anki si tu veux
  entendre les mots japonais sur les cartes.

### Compiler et charger l’extension

Depuis le dossier du dépôt, dans PowerShell :

```powershell
npm.cmd ci
npm.cmd run build
```

Puis dans Chrome ou Edge :

1. Ouvrir `chrome://extensions` ou `edge://extensions`.
2. Activer le **Mode développeur**.
3. Cliquer sur **Charger l’extension non empaquetée** et choisir le dossier
   `dist` du dépôt.

Cette installation utilise le mode développeur. L’extension reste liée au
dossier `dist` : ne pas le déplacer après l’avoir chargée.

Pour passer à un autre dossier, par exemple d’un zip déjà compilé à son propre
build, cliquer à nouveau sur **Charger l’extension non empaquetée** et choisir
le nouveau dossier. L’extension garde le même identifiant, donc les mêmes
données. Ne pas cliquer sur **Supprimer** avant : la suppression efface les
données de SubJap.

### Configurer Anki et l’audio

1. Installer AnkiConnect depuis sa page AnkiWeb, puis redémarrer Anki et le
   laisser ouvert pendant l’utilisation de SubJap. Dans Anki, l’installation se
   fait depuis **Outils > Extensions > Obtenir des extensions**, avec le code
   `2055492159`.
2. Au premier lancement, SubJap ouvre ses options. Installer le dictionnaire,
   puis, à l’étape Anki, vérifier la connexion et laisser SubJap créer ses decks
   et son modèle de note. Le dictionnaire japonais fournit des définitions en
   anglais. Si Anki contient déjà des cartes Migaku, faire une sauvegarde avant
   cette configuration : SubJap peut organiser ces cartes dans ses decks.
3. Pour avoir l’audio du mot, installer HyperTTS dans Anki. Configurer une
   balise realtime sur le modèle `Migaku Memory` en utilisant le champ `Lecture`
   comme source. L’installation se fait aussi depuis **Outils > Extensions >
   Obtenir des extensions**, avec le code `111623432`. SubJap préserve les
   personnalisations HyperTTS du modèle.

AnkiConnect est nécessaire pour envoyer des cartes. HyperTTS est facultatif ;
SubJap crée les cartes sans audio du mot si HyperTTS n’est pas configuré.
L’audio de la phrase, lorsqu’il est disponible, est capturé depuis la vidéo.

## IA facultative

L’enrichissement IA demande un Worker Cloudflare configuré pour SubJap. Pour
compiler une version avec cette fonction, définir
`VITE_SUBJAP_AI_ENDPOINT` dans `.env.local` avec l’URL du Worker. Le modèle
Gemini reste configuré côté Worker ; ne jamais mettre sa clé API dans l’extension
ni dans le dépôt. Sans endpoint, le reste de SubJap fonctionne normalement.
Voir [`worker/README.md`](worker/README.md) pour déployer son propre Worker.

Lorsque l’utilisateur clique sur **Enrichir avec l’IA**, le mot, la phrase et
quelques exemples sont envoyés au Worker pour générer une note. L’enrichissement
est facultatif et ne bloque pas la création de cartes.

Le manifeste demande l’accès à tous les sites pour pouvoir capturer l’onglet ;
les scripts de sous-titres ne s’exécutent que sur les plateformes prises en
charge. La capture de l’image a lieu quand l’utilisateur mine un mot. Les états
de vocabulaire restent dans le navigateur et Anki local ; le texte n’est envoyé
au Worker que si l’utilisateur demande l’enrichissement IA ou l’explication
d’une phrase (`T`), qui envoie le sous-titre affiché et ses deux voisins. La popup lit le
journal public `CHANGELOG.md` sur GitHub pour signaler les mises à jour.

## Mettre à jour

Depuis la racine du dépôt, lancer `npm run update` sous Linux ou
`npm.cmd run update` sous Windows (ou double-cliquer sur `mettre-a-jour.cmd`).
Le script récupère la version distante par avance rapide, installe les
dépendances si nécessaire et compile. Après une mise à jour manuelle,
recharger l’extension et les onglets vidéo.

La popup signale d’elle-même qu’une mise à jour est disponible, avec la liste
des nouveautés. Son bouton **Mettre à jour** lance ce même script, puis
recharge l’extension ; les nouveautés s’affichent une fois après la mise à
jour. Le bouton passe par un petit programme local (native messaging)
enregistré à l’installation et à chaque mise à jour pour Chrome et Edge,
ainsi que Chromium sous Linux. Si le navigateur est isolé (Snap ou Flatpak)
ou géré par une entreprise, le bouton peut être indisponible. Dans ce cas,
utiliser la commande manuelle si elle est autorisée.
