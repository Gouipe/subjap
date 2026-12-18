# Endpoint IA de SubJap

Ce Worker relaie les demandes IA de SubJap sans placer de clé API dans
l’extension. Gemini Helium utilise l’effort `minimal` pour les explications
(`explanation`) et `low` pour les notes Anki (par défaut, correction comprise).
Les anciens identifiants Sol et Hydrogen sélectionnent les explications,
Flash-Lite sélectionne les notes. Les installations existantes en bénéficient
dès le déploiement.

Les deux secrets restent configurés pour le [benchmark](../docs/benchmark-ia.md).
Seule la clé Google sert aux requêtes de production. Pour une première installation :

```powershell
npx.cmd wrangler login
npx.cmd wrangler secret put GEMINI_API_KEY --config worker/wrangler.toml
npx.cmd wrangler secret put OPENAI_API_KEY --config worker/wrangler.toml
npx.cmd wrangler deploy --config worker/wrangler.toml
```

Ne mettre aucune clé dans `.env.local`, le code de l’extension ou un message à la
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
