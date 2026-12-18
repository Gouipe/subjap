# Comparer les modèles IA de SubJap

Choisir séparément pour la phrase, le mot et la carte. Depuis la racine, avec Node 24 et Wrangler 4 installé ou disponible dans le cache npm et connecté au compte du Worker, commencer hors ligne.

```powershell
npm.cmd run benchmark:ia -- --preview
npm.cmd run benchmark:ia -- --preview --models production,helium-low --smoke
```

Ajouter `--live` pour publier une version de prévisualisation et payer les appels. `--smoke` garde le premier cas de chaque parcours. Pour une campagne ciblée, par exemple sur la phrase uniquement, utiliser la commande suivante.

```powershell
npm.cmd run benchmark:ia -- --preview --live --task phrase --models production,helium-low,helium-medium --repeat 3
```

Les autres tâches sont `mot` et `carte`. Les appels sont séquentiels, sans relance réseau, en alternant les configurations. Compter une requête supplémentaire possible par carte à plusieurs kanjis. Sans sélection, toutes les configurations de models.mjs participent.

La prévisualisation utilise les secrets existants par `wrangler versions upload`. Seule l'empreinte du jeton aléatoire du processus est publiée. L'accès expire après deux heures, fractionner les longues séries. La version reste dans l'historique Cloudflare. **Ne jamais déployer la version benchmark-ia en production.** Sans `--preview`, le mode live utilise les variables locales OPENAI_API_KEY et/ou GEMINI_API_KEY nécessaires, sans Cloudflare. Comparer les latences à mode identique.

## Lire les résultats

Conserver le dossier horodaté de benchmarks/ia/results/ (ignoré par Git). run.json contient les réponses brutes, paramètres, versions renvoyées, consommations et erreurs. Dans review.json, les réponses sont mélangées par cas sans identité du modèle. Avant de consulter run.json, remplir score et comment pour chaque réponse. Rejouer ensuite sans réseau avec `npm.cmd run benchmark:ia -- --report NOM_DU_DOSSIER`.

- 0 pour un contresens ou un enseignement faux, y compris une mauvaise lecture.
- 1 pour un sens plausible avec une omission majeure ou un découpage trompeur.
- 2 pour une réponse juste mais trop lourde ou peu explicite sur la forme.
- 3 pour une réponse juste, concise, qui relie la forme au sens dans le contexte.

Les erreurs techniques valent zéro et restent distinguées. Une note absente suspend la moyenne. Les contrôles de complétude vérifient couverture et traduction, construction et points, ou kanjis et candidats. Les cartes avec exemples incompatibles sont aussi comptées selon le corrigé. Ne pas pénaliser une abstention légitime. Les synonymes proposés restent à juger séparément, le dictionnaire local est absent. Les tokens des phrases et les listes de mots familiers sont figés. Le benchmark réutilise prompts par défaut, schémas, clients fournisseurs, délai de 25 secondes, parseurs et correction d’association de SubJap.

Examiner les erreurs pédagogiques avant la moyenne. À qualité comparable, préférer une attente courte pendant le visionnage puis le coût moindre. p50 et p95 incluent les échecs et corrections. Le coût standard estimé pour 100 actions inclut le raisonnement, sans remises ni quota gratuit. Un coût inconnu affiche ?. Six cas par tâche servent à repérer des problèmes, un p95 sur six observations est le maximum. Répéter et diversifier les cas avant une bascule.

## À chaque sortie

Ajouter une entrée dans [models.mjs](../benchmarks/ia/models.mjs) avec fournisseur, identifiant exact, plafond et effort, puis actualiser les prix [Google](https://aistudio.google.com/docs/pricing) et [OpenAI](https://developers.openai.com/api/docs/pricing). Prix initiaux du 18 décembre 2026. La référence production suit les réglages du code local. Helium utilise 16 384 jetons pour laisser de la place au raisonnement, Flash-Lite conserve les 900 de production. Une comparaison mesure donc la configuration entière.

Rejouer la référence en même temps que le candidat. Vérifier l'empreinte du corpus, des prompts et des schémas, ainsi que le commit et les versions réelles. Enrichir [cases.mjs](../benchmarks/ia/cases.mjs) avec les erreurs observées et un corrigé indépendant. Archiver les dossiers complets hors du dépôt pour conserver les campagnes.

## Essai du 18 décembre 2026

Six réponses exploitables, aucune correction, environ 0,0188 USD au tarif standard. Un seul exemple par tâche, sans notation à l'aveugle.

| Cas | Référence | Helium low |
| --- | ---: | ---: |
| もう戦いたくねえ | Sol medium 5,41 s | 3,60 s |
| しか | Sol medium 3,46 s | 1,38 s |
| 学生 | Flash-Lite 1,63 s | 2,20 s |

Les deux explications de phrase rendent la négation du souhait. Sol rattache plus directement しか au montant. Sur 学生, Flash-Lite retient à tort 学ぶ et 生きる. Helium choisit 大学 et 先生. Le contrôle automatique des exemples a été ajouté après cette observation à partir du corrigé initial.
