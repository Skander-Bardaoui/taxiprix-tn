# Installation — TaxiPrix TN

Ce guide installe TaxiPrix TN sur un projet Supabase hébergé, sans Docker et
sans Supabase local. À la fin, l'interface React, l'authentification anonyme,
les Edge Functions, la base PostgreSQL et les tarifs sont opérationnels.

## 1. Prérequis

| Outil | Version | Rôle |
| --- | --- | --- |
| Node.js | 22 ou plus récent | Frontend et CLI Supabase via `npx` |
| npm | fourni avec Node.js | Dépendances et scripts |
| Supabase CLI | 3.x, via `npx supabase` | Migrations, secrets et déploiement distant |
| Compte Supabase | gratuit ou payant | Base, Auth et Edge Functions |
| Clé OpenRouteService | compte actif | Géocodage et itinéraires |
| Git | récent | Récupération du dépôt |

Aucun accès `service_role` n'est nécessaire sur le poste de développement.
Aucune clé ne doit être écrite dans un fichier suivi par Git. Les commandes sont
données pour un shell bash (Git Bash sous Windows).

## 2. Créer le projet Supabase

1. Ouvrir <https://supabase.com/dashboard> et créer un projet.
2. Choisir une organisation, un nom, une région proche de la Tunisie et un mot
   de passe de base de données solide. Conserver ce mot de passe dans un coffre
   de secrets : la CLI peut le demander lors des opérations distantes.
3. Attendre la fin du provisionnement.
4. Relever le **project ref** : il apparaît dans l'URL du tableau de bord
   (`https://supabase.com/dashboard/project/<project-ref>`).

Un projet Supabase hébergé peut être utilisé directement. La CLI applique les
migrations et déploie les fonctions à distance ; Docker ne sert qu'au
développement local et n'est pas requis ici.

## 3. Activer la connexion anonyme

1. Ouvrir **Authentication > Sign In / Providers**.
2. Activer **Anonymous sign-ins**.
3. Vérifier que les inscriptions anonymes ne sont pas bloquées par une limite
   trop basse pour la recette. La valeur par défaut est de 30 inscriptions
   anonymes par heure et par adresse IP.

Sans cette activation, le frontend affiche « La connexion anonyme est désactivée
sur ce projet Supabase » et les Edge Functions refusent les requêtes sans JWT.

## 4. Récupérer les deux clés frontend

Dans **Project Settings > API** (ou **API Keys** selon l'interface) :

- **Project URL** : `https://<project-ref>.supabase.co` ;
- **anon public** ou **publishable key** : clé destinée au navigateur.

La clé `service_role` ne doit jamais être copiée dans le frontend, un fichier
`.env` versionné, une capture d'écran ou un journal. Le client React refuse
explicitement une clé JWT dont le rôle est `service_role`.

## 5. Lier le projet à la CLI

Depuis la racine du dépôt :

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
```

`supabase login` ouvre le navigateur ou demande un jeton d'accès. Le lien est
stocké dans `supabase/.temp/`, ignoré par Git.

Vérifier le lien :

```bash
npx supabase projects list
```

## 6. Appliquer le schéma, les politiques RLS et le seed

```bash
npx supabase db push --remote --include-seed
```

Confirmer l'application des migrations si la CLI le demande. Cette commande :

1. applique, dans l'ordre, les quatre migrations de `supabase/migrations/` ;
2. crée les tables `tariffs`, `estimates`, `trips` et `api_rate_limits` ;
3. active RLS et crée les politiques des estimations, trajets et tarifs actifs ;
4. installe `consume_rate_limit()` et `get_user_history_stats()` ;
5. charge `supabase/seed.sql`, qui insère le tarif actif officiel déjà présent
   dans l'ancienne configuration.

Le seed ne contient aucun montant inventé : les frais d'attente restent `null`.
Les trois suppléments sont actifs et vérifiés, d'après la décision ministérielle
du 14 décembre 2022 : nuit +50 % de 21 h à 5 h, 4 500 millimes au départ d'une
station d'aéroport, 1 000 millimes par bagage de plus de 10 kg.

Vérifications dans **Table Editor** :

- `tariffs` contient une ligne avec `active = true`, `base_fare_millimes = 900`,
  `step_millimes = 47`, `step_meters = 79` et les deux plages de pointe à `1.4` ;
- `estimates`, `trips` et `api_rate_limits` sont vides ;
- RLS est activé sur les quatre tables.

Si `db push` signale que l'historique de migrations diverge, ne pas utiliser
`--include-all` à l'aveugle : comparer d'abord local et distant avec
`npx supabase migration list --remote`. Sur un projet neuf, `db push` doit
passer sans option supplémentaire.

Pour recharger uniquement le seed sur un projet déjà migré, coller le contenu de
`supabase/seed.sql` dans le **SQL Editor** du tableau de bord. Le script utilise
`on conflict (id) do update` et reste idempotent.

## 7. Configurer les secrets des Edge Functions

```bash
npx supabase secrets set \
  ORS_API_KEY=<cle-openrouteservice> \
  ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174
```

| Secret | Obligatoire | Rôle |
| --- | --- | --- |
| `ORS_API_KEY` | oui | Clé OpenRouteService, lue uniquement côté Edge Function |
| `ALLOWED_ORIGINS` | oui en production | Origines CORS exactes, séparées par des virgules |
| `GEOCODE_CACHE_TTL_SECONDS` | non | Durée du cache de géocodage, `3600` par défaut |

`ALLOWED_ORIGINS` n'accepte jamais `*` et n'accepte pas de chemin. En local, les
deux origines Vite par défaut sont déjà utilisées si le secret est absent. En
production, remplacer ou compléter par l'origine exacte du site, par exemple
`https://taxiprix-tn.vercel.app`. Les URL de prévisualisation Vercel changent à
chaque déploiement : les ajouter individuellement seulement si elles doivent
appeler les fonctions.

Vérifier sans afficher les valeurs :

```bash
npx supabase secrets list
```

La commande ne révèle que les noms et des empreintes. Ne jamais lancer
`supabase secrets set` avec la clé dans un historique de shell partagé ; utiliser
un gestionnaire de secrets ou un terminal privé.

## 8. Déployer les Edge Functions

```bash
npx supabase functions deploy geocode estimate --remote --use-api
```

`--use-api` construit les fonctions côté Supabase, donc Docker n'est pas requis.
Les deux fonctions restent protégées par la vérification JWT définie dans
`supabase/config.toml` (`verify_jwt = true`). Ne jamais déployer avec
`--no-verify-jwt` : cela exposerait le géocodage et le routage à des appels
anonymes sans session.

Vérifier le déploiement :

```bash
npx supabase functions list --remote
```

Les secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` et
`SUPABASE_SERVICE_ROLE_KEY` sont fournis automatiquement par Supabase aux
fonctions hébergées. Il ne faut pas les définir manuellement.

## 9. Vérifier l'API distante

Remplacer `<project-ref>` et `<anon-key>`.

### 9.1 Refus sans jeton

```bash
curl -i -X POST \
  "https://<project-ref>.supabase.co/functions/v1/estimate" \
  -H "Content-Type: application/json" \
  -d '{
    "origin": {"lat": 36.8065, "lon": 10.1815},
    "destination": {"lat": 36.8510, "lon": 10.2272}
  }'
```

La réponse attendue est `401`. Elle prouve que la passerelle Supabase exige un
JWT avant d'exécuter la fonction.

### 9.2 Obtenir un jeton anonyme

```bash
curl -s -X POST \
  "https://<project-ref>.supabase.co/auth/v1/signup" \
  -H "apikey: <anon-key>" \
  -H "Content-Type: application/json" \
  -d '{}'
```

La réponse contient `access_token` et `user.id`. Conserver `access_token` dans
une variable de terminal privée :

```bash
TOKEN=<access_token>
```

### 9.3 Géocodage

```bash
curl -s \
  "https://<project-ref>.supabase.co/functions/v1/geocode?q=Tunis" \
  -H "apikey: <anon-key>" \
  -H "Authorization: Bearer $TOKEN"
```

La réponse est un tableau d'objets `{label, lat, lon}`. Les résultats hors
Tunisie sont filtrés.

Pour retrouver l'adresse d'un point choisi sur la carte :

```bash
curl -s \
  "https://<project-ref>.supabase.co/functions/v1/geocode?lat=36.8065&lon=10.1815" \
  -H "apikey: <anon-key>" \
  -H "Authorization: Bearer $TOKEN"
```

Le géocodage inverse renvoie au plus un résultat tunisien. Il partage la même
limite de débit et le même cache que la recherche par texte.

### 9.4 Estimation

```bash
curl -s -X POST \
  "https://<project-ref>.supabase.co/functions/v1/estimate" \
  -H "apikey: <anon-key>" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "origin": {"lat": 36.8065, "lon": 10.1815},
    "destination": {"lat": 36.8510, "lon": 10.2272},
    "departure_time": "2026-11-16T07:30:00",
    "origin_label": "Tunis Centre",
    "dest_label": "Aéroport Tunis-Carthage"
  }'
```

La réponse contient `estimate_id`, `price_min`, `price_max`, `breakdown`,
`distance_km`, `duration_min`, `warnings` et `route_geometry`. Le prix dépend de
l'itinéraire réel OpenRouteService et n'est donc pas une valeur fixe.

Un `503` avec `ors_configuration_error` indique que `ORS_API_KEY` est absent. Un
`503` avec `upstream_authentication_failed` indique une clé invalide ou sans
quota. Un `503` avec `tariff_configuration_error` indique que le tarif actif
manque ou est invalide : vérifier le seed.

## 10. Lancer le frontend en local

```bash
cd frontend
cp .env.example .env
```

Renseigner `frontend/.env` :

```dotenv
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```

Puis :

```bash
npm ci
npm run dev
```

Ouvrir <http://localhost:5173>. Les deux origines locales autorisées sont
`http://localhost:5173` et `http://127.0.0.1:5173` ; utiliser l'une de ces deux
URL exactes. Toute modification de `.env` impose un redémarrage de Vite.

`frontend/.env` est ignoré par Git. Les variables `VITE_*` sont intégrées au
bundle : elles doivent rester publiques et ne contenir que l'URL et la clé anon
ou publishable.

## 11. Recette fonctionnelle

1. Ouvrir l'application dans un navigateur et vérifier qu'aucune erreur de
   session n'apparaît.
2. Saisir « Tunis Centre » au départ et « Aéroport Tunis-Carthage » à la
   destination, puis choisir les suggestions.
3. Lancer l'estimation : la carte affiche le tracé, la fourchette, la distance,
   la durée, le détail et les avertissements.
4. Depuis le résultat, enregistrer le prix réellement payé, par exemple `8,500`.
5. Ouvrir `/historique` : l'estimation apparaît avec son prix réel.
6. Ouvrir l'application dans un second navigateur ou une fenêtre privée : une
   autre session anonyme est créée et l'historique du premier navigateur est
   invisible.
7. Supprimer une estimation : elle disparaît de l'historique et le trajet
   associé est supprimé par cascade.
8. Vérifier `/tarifs` : la base affiche les valeurs du seed, y compris les trois
   suppléments vérifiés, sans donnée inventée.

## 12. Vérifier l'isolation RLS

Sur Supabase hébergé, `supabase test db --remote` utilise un rôle CLI restreint
qui ne peut pas écrire dans `auth.users`. Exécuter le script avec le rôle
`postgres`, sans Docker :

```bash
npx supabase db query --remote --yes --file supabase/tests/rls_isolation.sql
```

Le test pgTAP ouvre une transaction, crée deux utilisateurs de test, vérifie
18 assertions puis annule tout (`rollback`). Il prouve notamment :

- un utilisateur ne lit ni ne supprime les estimations d'un autre ;
- il ne lit ni ne supprime les trajets d'un autre ;
- il ne peut pas insérer une estimation directement ;
- il ne peut pas rattacher un trajet à l'estimation d'un autre ;
- un seul trajet est possible par estimation ;
- les tarifs inactifs sont invisibles ;
- les compteurs de débit ne sont pas accessibles aux clients ;
- les statistiques ne portent que sur ses propres lignes.

Compléter avec le test navigateur de l'étape 11 : l'isolation doit aussi être
constatée avec deux sessions anonymes distinctes.

## 13. Mettre à jour les tarifs

Les tarifs vivent uniquement en base. Ne jamais coder un montant dans le
frontend ou la logique de calcul.

- Pour modifier le tarif actif, mettre à jour la ligne `active = true` dans
  `tariffs` avec le **SQL Editor** ou une nouvelle migration si le changement
  doit être reproductible.
- Conserver `null` pour toute valeur non vérifiée et `verified = false` pour un
  supplément non confirmé.
- Un supplément n'est appliqué que si `enabled = true` et si son montant ou son
  pourcentage est renseigné.
- Après une modification, relancer la recette et vérifier le détail
  `breakdown.surcharges`.
- Ne jamais créer une deuxième ligne active : un index unique partiel l'interdit.

Exemple de contrôle en lecture seule :

```sql
select id, active, last_update, base_fare_millimes, step_millimes, step_meters
from public.tariffs
where active = true;
```

## 14. Dépannage

| Symptôme | Cause probable | Correction |
| --- | --- | --- |
| « La connexion anonyme est désactivée » | Fournisseur anonyme inactif | Activer Anonymous dans Authentication |
| `401` sur les Edge Functions | JWT absent ou expiré | Recharger l'application ; vérifier que `apikey` et `Authorization` sont envoyés |
| `403` avec `forbidden` | Origine absente de `ALLOWED_ORIGINS` | Ajouter l'origine exacte, sans chemin ni `*` |
| `503` `ors_configuration_error` | Secret `ORS_API_KEY` absent | `npx supabase secrets set ORS_API_KEY=...` |
| `503` `upstream_authentication_failed` | Clé ORS invalide ou quota dépassé | Vérifier la clé et le compte OpenRouteService |
| `503` `tariff_configuration_error` | Seed absent ou tarif invalide | Recharger `supabase/seed.sql` |
| Aucune suggestion d'adresse | ORS indisponible, quota ou clé invalide | Vérifier les logs de la fonction `geocode` |
| `.env` ignoré par Vite | Serveur non redémarré | Arrêter puis relancer `npm run dev` |
| Historique vide dans un autre navigateur | Comportement attendu | Chaque session anonyme possède son historique |
| Session perdue | Données du site effacées | Une nouvelle session anonyme démarre, avec un historique vide |

Les logs des Edge Functions sont disponibles dans **Edge Functions > Logs**.
Ils ne doivent jamais contenir la clé ORS, un JWT complet ou une clé
`service_role`.

## 15. Sécurité

- La clé `service_role` reste exclusivement dans les secrets Supabase.
- La clé ORS reste exclusivement dans les secrets Supabase.
- Les variables `VITE_*` sont publiques par conception.
- Aucun fichier `.env`, jeton ou export de données n'est versionné.
- `ALLOWED_ORIGINS` reste une liste explicite d'origines.
- Les fonctions déployées conservent `verify_jwt = true`.
- En cas de fuite d'une clé ORS, la révoquer chez OpenRouteService puis exécuter
  à nouveau `npx supabase secrets set ORS_API_KEY=<nouvelle-cle>`.
- En cas de fuite d'une clé `service_role`, la révoquer dans Supabase et
  redéployer les fonctions si nécessaire.

Pour la mise en production, suivre `docs/DEPLOY.md`.
