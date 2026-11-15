# Déploiement — TaxiPrix TN

Ce guide décrit la mise en production sur Supabase (PostgreSQL, Auth, Edge
Functions) et sur un hébergeur statique, avec Vercel comme exemple. Il suppose
que l'installation locale de `docs/SETUP.md` fonctionne.

## 1. Architecture de production

```text
Navigateur
  ├── SPA React statique (Vercel ou autre)
  ├── Supabase Auth (JWT anonyme)
  ├── Edge Functions geocode / estimate (Deno)
  └── PostgREST + PostgreSQL (RLS)
        Edge Functions ── service_role ──> PostgreSQL
        Edge Functions ── HTTPS + clé ───> OpenRouteService
        SPA ── tuiles ───────────────────> OpenStreetMap
```

- La SPA ne détient que l'URL Supabase et la clé anon ou publishable.
- Les Edge Functions détiennent `ORS_API_KEY` et le client `service_role`.
- Les clients n'ont aucun accès en écriture directe aux estimations.
- Les trajets et estimations sont filtrés par RLS selon `auth.uid()`.

## 2. Séparer les environnements

Utiliser deux projets Supabase distincts :

| Environnement | Projet | Origines autorisées |
| --- | --- | --- |
| Développement | projet de recette | `http://localhost:5173`, `http://127.0.0.1:5173` |
| Production | projet dédié | domaine de production exact |

Ne pas réutiliser la base de développement pour la production. Les secrets ORS
peuvent être différents afin de suivre les quotas séparément.

## 3. Déployer la base et les fonctions

Depuis la racine du dépôt, sur le projet de production :

```bash
npx supabase login
npx supabase link --project-ref <project-ref-production>
npx supabase db push --remote --include-seed
```

Vérifier ensuite les secrets :

```bash
npx supabase secrets set \
  ORS_API_KEY=<cle-openrouteservice> \
  ALLOWED_ORIGINS=https://<domaine-production>
```

Ajouter les origines supplémentaires uniquement si elles sont stables et
exactes :

```bash
npx supabase secrets set \
  ALLOWED_ORIGINS=https://<domaine-production>,https://<domaine-admin>
```

Ne jamais utiliser `*`. Les URL de prévisualisation Vercel changent à chaque
déploiement ; les ajouter au cas par cas seulement si nécessaire.

Déployer les fonctions sans Docker :

```bash
npx supabase functions deploy geocode estimate --remote --use-api
```

Vérifier :

```bash
npx supabase functions list --remote
npx supabase secrets list
```

La vérification JWT doit rester active (`verify_jwt = true` dans
`supabase/config.toml`). Ne pas déployer avec `--no-verify-jwt`.

Exécuter les tests RLS sur la base distante :

```bash
npx supabase db query --remote --yes --file supabase/tests/rls_isolation.sql
```

`supabase test db --remote` ne convient pas sur Supabase hébergé : le rôle CLI
créé pour les tests n'a pas les droits d'écriture sur `auth.users` et `public`.
La commande `db query` utilise le rôle `postgres` et fait échouer le test au
premier échec grâce à `finish(true)`.

Le script pgTAP travaille dans une transaction annulée à la fin. Il ne doit
laisser aucune donnée de test.

## 4. Déployer le frontend sur Vercel

### 4.1 Importer le dépôt

1. Dans Vercel, choisir **Add New > Project**.
2. Importer le dépôt Git.
3. Régler **Root Directory** sur `frontend`.
4. Vérifier la configuration :
   - Framework Preset : **Vite** ;
   - Install Command : `npm ci` ;
   - Build Command : `npm run build` ;
   - Output Directory : `dist`.
5. Ne pas modifier la racine du dépôt : le backend Supabase est déjà hébergé.

Le fichier `frontend/vercel.json` réécrit toutes les routes vers `index.html`
pour que React Router fonctionne sur `/resultat`, `/historique` et `/tarifs`.

### 4.2 Variables d'environnement

Ajouter, pour **Production** et **Preview** si les prévisualisations doivent
fonctionner :

| Variable | Valeur |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | clé anon ou publishable |

Ces variables sont publiques et intégrées au bundle. Ne jamais y placer la clé
`service_role`, la clé ORS ou un mot de passe de base.

Redéployer après tout changement de variable : Vite les fige au moment du build.

### 4.3 Domaine et CORS

1. Déployer une première fois pour obtenir l'URL stable, par exemple
   `https://taxiprix-tn.vercel.app`.
2. Mettre à jour le secret `ALLOWED_ORIGINS` avec cette origine exacte.
3. Si un domaine personnalisé est ajouté, l'ajouter aussi à
   `ALLOWED_ORIGINS` puis redéployer le frontend si nécessaire.
4. Dans Supabase **Authentication > URL Configuration**, renseigner le domaine
   de production comme **Site URL** pour les futurs parcours d'authentification.

Les secrets Supabase s'appliquent aux nouvelles invocations. Un redéploiement
des fonctions n'est pas nécessaire après une simple mise à jour de
`ALLOWED_ORIGINS`.

## 5. Déployer sur un autre hébergeur statique

L'application est une SPA Vite classique :

```bash
cd frontend
npm ci
npm run build
```

Publier le contenu de `frontend/dist/` sur Netlify, Cloudflare Pages, GitHub
Pages ou un serveur statique. Configurer une réécriture de toutes les routes
vers `index.html`, puis ajouter l'origine exacte à `ALLOWED_ORIGINS`.

Ne pas servir le dossier `frontend/` complet : seuls les fichiers de `dist/`
doivent être publics.

## 6. Ordre de livraison

Pour une version qui modifie le schéma, les fonctions et l'interface :

1. sauvegarder la base de production ;
2. appliquer les migrations (`db push --remote`) ;
3. déployer les Edge Functions ;
4. déployer le frontend ;
5. exécuter les contrôles de l'étape 7.

Un déploiement de frontend seul est possible si le contrat de l'API ne change
pas. Un déploiement de fonctions seul est possible si la base est déjà
compatible.

## 7. Contrôles après déploiement

### 7.1 API

- Une requête `estimate` sans `Authorization` renvoie `401`.
- Une requête authentifiée renvoie un `estimate_id` et une fourchette.
- `geocode?q=Tunis` renvoie des suggestions tunisiennes.
- `geocode?lat=36.8065&lon=10.1815` renvoie une adresse tunisienne lisible.
- Une origine non autorisée renvoie `403`.
- Les logs ne contiennent ni clé ORS ni jeton complet.

### 7.2 Interface

1. Charger le site en production, sans erreur de console ni de session.
2. Estimer Tunis Centre vers l'aéroport Tunis-Carthage.
3. Choisir le départ et la destination sur la carte, puis déplacer un repère :
   les adresses doivent se mettre à jour.
4. Vérifier le tracé, la fourchette, le détail et les avertissements.
5. Enregistrer un prix réel à trois décimales maximum.
6. Vérifier l'historique, la recherche, les statistiques et la suppression.
7. Recharger `/resultat` et `/historique` directement : la réécriture SPA doit
   fonctionner.
8. Ouvrir une fenêtre privée : l'historique doit être vide et indépendant.
9. Vérifier `/tarifs` : aucun montant inventé, les trois suppléments vérifiés
   sont visibles avec leurs valeurs officielles.

### 7.3 Accessibilité

Refaire un audit axe sur les quatre écrans en mobile (390 × 844) et en bureau
(1440 × 1000). Aucune violation WCAG 2.1 AA ne doit être introduite. Ce contrôle
reste manuel : il n'est pas exécuté par la CI.

## 8. CI

Le workflow `.github/workflows/ci.yml` vérifie à chaque push et pull request :

- l'installation reproductible du frontend avec `npm ci` ;
- `npm run lint` ;
- `npm run build` (TypeScript strict puis Vite) ;
- la vérification de types Deno des Edge Functions ;
- les tests Deno sans appel réseau.

La CI ne déploie rien et n'accède à aucune base. Elle n'a donc besoin d'aucun
secret. Le déploiement reste manuel et contrôlé. Les tests pgTAP et la recette
réelle se font sur le projet lié avec les commandes de ce guide.

## 9. Rollback

### Frontend

Utiliser l'historique Vercel pour redéployer la version précédente. Vérifier
ensuite que le contrat d'API attendu correspond toujours aux fonctions en
place.

### Edge Functions

Depuis un commit antérieur connu comme stable :

```bash
git checkout <commit-ou-tag>
npx supabase functions deploy geocode estimate --remote --use-api
```

Revenir ensuite sur la branche de travail. Les secrets ne sont pas modifiés par
un redéploiement.

### Base de données

Les migrations sont appliquées dans un ordre croissant et ne sont pas annulées
automatiquement. Pour revenir en arrière :

1. restaurer une sauvegarde si les données sont concernées ;
2. sinon, écrire une nouvelle migration compensatoire et la déployer ;
3. ne jamais supprimer une migration déjà appliquée en production.

Toujours vérifier `npx supabase migration list --remote` avant une opération
risquée.

## 10. Surveillance et limites

- Surveiller les logs des fonctions `geocode` et `estimate` dans Supabase.
- Surveiller le quota OpenRouteService : une clé épuisée produit des `503`.
- La durée ORS ne contient pas le trafic en temps réel ; chaque estimation
  affiche un avertissement.
- Le prix reste principalement basé sur la distance ; les multiplicateurs de
  pointe modifient la durée affichée.
- Les suppléments appliqués sont ceux de la décision du 14 décembre 2022 :
  nuit +50 % de 21 h à 5 h, 4 500 millimes au départ d'une station d'aéroport,
  1 000 millimes par bagage de plus de 10 kg. Les frais d'attente restent à zéro
  tant que leur tarif officiel n'est pas renseigné.
- Chaque navigateur possède sa session anonyme et son historique. Vider les
  données du site crée une nouvelle session et perd l'accès à l'ancien
  historique.
- Une estimation n'accepte qu'un seul prix réel.
- Les fonctions peuvent subir un démarrage à froid ; l'interface affiche un
  chargement, pas une erreur immédiate.

## 11. Checklist de mise en production

- [ ] Projet Supabase de production distinct créé.
- [ ] Connexion anonyme activée.
- [ ] Migrations et seed appliqués.
- [ ] Tarif actif unique et montants vérifiés.
- [ ] `ORS_API_KEY` défini dans les secrets Supabase.
- [ ] `ALLOWED_ORIGINS` limité aux origines exactes.
- [ ] Fonctions déployées avec vérification JWT.
- [ ] `npx supabase db query --remote --yes --file supabase/tests/rls_isolation.sql` passe (18 assertions).
- [ ] Requête sans jeton refusée en `401`.
- [ ] Variables `VITE_*` configurées sur l'hébergeur.
- [ ] Réécriture SPA active sur l'hébergeur.
- [ ] Parcours estimation → prix réel → historique validé.
- [ ] Isolation entre deux navigateurs validée.
- [ ] Audit axe mobile et bureau validé.
- [ ] Aucun secret dans Git, les bundles, les réponses ou les logs.
