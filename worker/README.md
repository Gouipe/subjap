# Endpoint IA de SubJap

Ce Worker relaie les demandes IA de SubJap sans placer de clé API dans
l’extension. Il utilise Gemini 3.5 Flash-Lite pour l’enrichissement des notes,
et GPT‑6.2 Sol avec l’effort de raisonnement `medium` pour « Expliquer la
phrase » et « Expliquer le mot ». L’ancien identifiant `gemini-4-hydrogen`
reste accepté comme alias : après le déploiement du Worker, les installations
existantes utilisent aussi GPT‑6.2 Sol sans réinstallation.

Les clés restent dans les secrets Cloudflare. Comme Gemini est déjà configuré,
la bascule demande seulement d’ajouter la clé OpenAI puis de redéployer :

```powershell
npx.cmd wrangler login
npx.cmd wrangler secret put OPENAI_API_KEY --config worker/wrangler.toml
npx.cmd wrangler deploy --config worker/wrangler.toml
```

Si le Worker est installé de zéro, ajouter aussi `GEMINI_API_KEY` avant le
déploiement, car l’enrichissement des cartes l’utilise encore. La clé OpenAI se
crée sur la [plateforme API OpenAI](https://platform.openai.com/api-keys). Elle
n’est pas la clé Google, et l’abonnement ChatGPT ne couvre pas automatiquement
les dépenses API.
Ne pas la mettre dans `.env.local`, le code de l’extension ou un message à la
personne avec qui l’on partage SubJap.

Copier l’URL `workers.dev` affichée dans un fichier `.env.local` à la racine :

```dotenv
VITE_SUBJAP_AI_ENDPOINT=https://subjap-ai.<votre-compte>.workers.dev
```

Puis reconstruire l’extension :

```powershell
npm.cmd run build
```

La personne qui installe cette même extension n’a pas besoin de sa propre clé :
ses demandes passent par le Worker et sont facturées sur le compte API du
propriétaire. L’extension déjà installée continue également à fonctionner avec
ce Worker après son déploiement. Il suffit de partager l’extension, pas les
secrets. Ajouter une limite d’usage Cloudflare pour encadrer les appels au
Worker.

`ALLOWED_ORIGINS` (dans `worker/wrangler.toml`) vaut l’origine de l’extension,
`chrome-extension://cahpadjckhokgbglcanpijmloignnecd` : le Worker répond 403 à
toute autre origine. Un script hors navigateur peut falsifier cet en-tête ;
cette vérification n’est donc pas une authentification.

Le Worker limite les prompts à 20 000 caractères, utilise une sortie JSON
structurée et ne renvoie jamais la clé API au navigateur.
