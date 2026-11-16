# TaxiPrix TN

**Application en ligne :** [https://taxiprix-tn.vercel.app/](https://taxiprix-tn.vercel.app/)

Estimation du prix d'une course en taxi individuel en Tunisie. L'utilisateur
choisit un départ et une destination, l'application calcule l'itinéraire routier,
applique les multiplicateurs horaires puis affiche une fourchette en dinars
tunisiens (TND), avec la possibilité d'enregistrer le prix réellement payé.

## Sommaire

- [Architecture](#architecture)
- [Démarrage rapide](#démarrage-rapide)
- [Fonctionnalités](#fonctionnalités)
- [API](#api)
- [Données et tarifs](#données-et-tarifs)
- [Sécurité](#sécurité)
- [Tests et CI](#tests-et-ci)
- [Structure](#structure)
- [Limites connues](#limites-connues)

## Architecture

```mermaid
flowchart LR
  U["Navigateur"] -->|"Auth anonyme"| A["Supabase Auth"]
  U -->|"JWT + JSON"| G["Edge Function geocode"]
  U -->|"JWT + JSON"| E["Edge Function estimate"]
  U -->|"PostgREST + RLS"| P[("PostgreSQL")]
  E -->|"service_role"| P
  G -->|"HTTPS"| O["OpenRouteService"]
  E -->|"HTTPS"| O
  U -->|"Carte et tracé"| M["Leaflet + OpenStreetMap"]
```

| Couche | Technologie | Rôle |
| --- | --- | --- |
| Interface | React 19, Vite, TypeScript strict, Tailwind CSS v4 | SPA responsive en français |
| Authentification | Supabase Auth | Session anonyme persistée par navigateur |
| API métier | Supabase Edge Functions (Deno 2) | Géocodage, routage, tarification, persistance |
| Base | PostgreSQL + RLS | Tarifs, estimations, trajets, compteurs de débit |
| Accès données | PostgREST | Lecture des tarifs, de l'historique et des statistiques |
| Cartographie | Leaflet, react-leaflet, tuiles OSM | Sélection des lieux et tracé |
| Géocodage et routage | OpenRouteService | Adresses tunisiennes, itinéraire `driving-car` |

Le calcul tarifaire est une fonction pure en TypeScript, sans accès HTTP ni
fichier. Les Edge Functions authentifient le JWT, appliquent une limite de
débit, chargent le tarif actif, appellent OpenRouteService et enregistrent
l'estimation avec le client `service_role`. Le frontend ne peut jamais insérer
ni modifier une estimation.

## Démarrage rapide

Prérequis : Node.js 22+, un projet Supabase, une clé OpenRouteService. Aucun
Supabase local ni Docker n'est nécessaire.

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push --remote --include-seed
npx supabase secrets set ORS_API_KEY=<cle> ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174,http://127.0.0.1:5174
npx supabase functions deploy geocode estimate --remote --use-api

cd frontend
cp .env.example .env
# Renseigner VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY
npm ci
npm run dev
```

Activer auparavant **Anonymous sign-ins** dans **Authentication > Sign In /
Providers**. Le guide détaillé, y compris les vérifications `401`, la recette
fonctionnelle et les tests RLS, se trouve dans [`docs/SETUP.md`](docs/SETUP.md).
La mise en production est décrite dans [`docs/DEPLOY.md`](docs/DEPLOY.md).

## Fonctionnalités

- Estimation par adresse avec autocomplétion, position GPS et inversion du
  trajet.
- Sélection du départ et de la destination par clic sur la carte, avec repères
  déplaçables et géocodage inverse pour obtenir une adresse lisible.
- Carte Leaflet avec marqueurs et tracé GeoJSON.
- Fourchette de prix, distance, durée, détail du calcul et avertissements.
- Multiplicateurs de pointe selon l'heure locale tunisienne (UTC+1).
- Suppléments nuit, aéroport et bagages configurables, désactivés tant que leurs
  montants officiels ne sont pas vérifiés.
- Enregistrement du prix réellement payé, avec au plus un trajet par estimation.
- Historique paginé, recherche par adresse, statistiques et suppression.
- Session anonyme isolée par navigateur, protégée par RLS.
- Interface entièrement française, responsive, accessible au clavier.

Routes : `/` (Estimer), `/resultat`, `/historique`, `/tarifs`. Toute autre URL
redirige vers `/`.

## API

### Authentification

Le frontend ouvre ou restaure une session anonyme Supabase. Chaque appel aux
Edge Functions envoie `Authorization: Bearer <access_token>` et `apikey`.
Une requête sans JWT est refusée en `401` par la passerelle Supabase.

### `GET /functions/v1/geocode?q=...`

Recherche d'adresses en Tunisie, limitée à cinq résultats. Réponse :

```json
[
  { "label": "Tunis, Tunisie", "lat": 36.8065, "lon": 10.1815 }
]
```

Le même endpoint accepte `?lat=36.8065&lon=10.1815` pour le géocodage inverse.
Il renvoie au plus un résultat tunisien, utilisé après un clic sur la carte ou
le déplacement d'un repère.

### `POST /functions/v1/estimate`

```json
{
  "origin": { "lat": 36.8065, "lon": 10.1815 },
  "destination": { "lat": 36.8510, "lon": 10.2272 },
  "departure_time": "2026-11-16T07:30:00",
  "force_night": null,
  "force_airport": null,
  "luggage_count": 0,
  "origin_label": "Tunis Centre",
  "dest_label": "Aéroport Tunis-Carthage"
}
```

Tous les champs sauf `origin` et `destination` sont optionnels. Sans fuseau,
`departure_time` est interprété en heure locale tunisienne. Les coordonnées sont
bornées à la Tunisie. La réponse contient `estimate_id`, `price_min`,
`price_max`, `breakdown`, `distance_km`, `duration_min`, `warnings` et
`route_geometry`. Les montants sont des entiers en millimes.

Limites de débit par utilisateur : 120 géocodages puis 20 estimations par
minute. Le cache de géocodage est en mémoire, avec une durée par défaut de
3 600 secondes.

### Erreurs

Les erreurs applicatives suivent le format `{"detail": "...", "code": "..."}`,
avec un message en français.

| Cas | Statut |
| --- | --- |
| JWT absent ou invalide | `401` |
| Origine CORS refusée | `403` |
| Limite de débit dépassée | `429` |
| Corps invalide, coordonnées hors Tunisie, aucun itinéraire | `422` |
| Clé ORS absente ou invalide, quota, configuration tarifaire | `503` |
| Service externe indisponible ou réponse invalide | `502` |
| Timeout OpenRouteService (10 s) | `504` |

## Données et tarifs

Quatre tables :

| Table | Contenu | Accès client |
| --- | --- | --- |
| `tariffs` | Versions du barème, une seule active | Lecture des lignes actives |
| `estimates` | Estimations créées par `estimate` | Lecture et suppression de ses lignes |
| `trips` | Prix réellement payé, un par estimation | Lecture, insertion et suppression de ses lignes |
| `api_rate_limits` | Compteurs des Edge Functions | Aucun accès |

Règles métier :

- 1 TND = 1 000 millimes. Les montants restent entiers dans l'API et la base ;
  seul `frontend/src/utils/format.ts` produit `6,850 DT`.
- La fourchette est arrondie à 0,1 DT à l'affichage.
- Le tarif de référence du 15 décembre 2022 est `900` millimes de base, puis
  `47` millimes par pas de `79` mètres ; facteurs `1.0` à `1.2`.
- Les plages `07:00–09:00` et `16:30–19:00` appliquent un facteur de durée de
  `1.4`. La fin est exclusive.
- Les frais d'attente et les suppléments nuit, aéroport et bagages restent
  `null`, désactivés et `verified = false` tant que les valeurs officielles ne
  sont pas confirmées. Aucun montant n'est deviné.
- Un supplément appliqué apparaît dans `breakdown.surcharges` ; un supplément non
  vérifié ajoute un avertissement.
- Les tarifs ne sont jamais codés en dur dans la logique métier : ils viennent de
  la table `tariffs`, alimentée par `supabase/seed.sql`.

## Sécurité

- RLS activé sur les quatre tables. Un utilisateur ne voit que ses estimations
  et ses trajets.
- L'insertion d'une estimation est réservée à l'Edge Function avec
  `service_role` ; les clients n'ont aucun `INSERT` direct.
- Un trajet ne peut cibler que sa propre estimation, avec une clé étrangère
  composite et un index unique par estimation.
- Les tarifs inactifs ne sont pas visibles des clients.
- `ORS_API_KEY` et la clé `service_role` vivent uniquement dans les secrets
  Supabase. Ils ne sont jamais renvoyés, journalisés ni inclus dans le bundle.
- Le frontend n'utilise que `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`,
  refuse une clé JWT `service_role` et exige HTTPS hors hôte local.
- CORS accepte uniquement les origines exactes de `ALLOWED_ORIGINS`, jamais `*`.
- Les corps, labels, prix réels, bagages et géométries sont bornés côté serveur.

## Tests et CI

```bash
# Calcul tarifaire, validation, erreurs, ORS mocké et handlers (Deno)
npx --yes deno test --allow-read supabase/functions/tests

# Vérification de types des Edge Functions
npx --yes deno check --node-modules-dir=auto \
  supabase/functions/estimate/index.ts \
  supabase/functions/geocode/index.ts \
  scripts/migrate_data.ts

# Frontend
cd frontend
npm ci
npm run lint
npm run build

# RLS et contraintes sur le projet Supabase lié
npx supabase db query --remote --yes --file supabase/tests/rls_isolation.sql
```

- Les tests Deno n'effectuent aucun appel réseau : ORS et Supabase sont mockés.
- Les 106 tests couvrent aussi le géocodage inverse et le cache des points.
- Les 22 golden cases reproduisent l'oracle tarifaire historique, montant par
  montant.
- Le test pgTAP couvre 18 assertions d'isolation, de permissions et d'unicité.
- `.github/workflows/ci.yml` exécute lint, build et tests Deno sans Docker ni
  secret. Les tests de base et la recette réelle restent des étapes manuelles
  sur le projet lié.

## Structure

```text
.
├── .github/workflows/ci.yml
├── docs/
│   ├── DEPLOY.md
│   └── SETUP.md
├── frontend/
│   ├── src/
│   │   ├── components/       # shell, carte, formulaires, états
│   │   ├── hooks/            # session, debounce, géocodage, tarifs
│   │   ├── pages/            # Estimer, Résultat, Historique, Tarifs
│   │   ├── services/         # client Supabase, Edge Functions, PostgREST
│   │   ├── types/            # contrats TypeScript
│   │   └── utils/            # formatage TND, session locale
│   ├── .env.example
│   ├── vercel.json
│   └── vite.config.ts
├── scripts/
│   └── migrate_data.ts       # rapport d'archive, aucune écriture Supabase
├── stitch_taxiprix_tn_estimator/  # maquettes de référence
└── supabase/
    ├── config.toml
    ├── functions/
    │   ├── _shared/          # calcul, ORS, validation, erreurs, CORS
    │   ├── estimate/
    │   ├── geocode/
    │   └── tests/
    ├── migrations/
    ├── seed.sql
    └── tests/rls_isolation.sql
```

## Limites connues

- OpenRouteService ne fournit pas le trafic en temps réel. Le multiplicateur de
  pointe ajuste la durée estimée, pas directement le prix, et chaque estimation
  affiche un avertissement.
- Le prix reste principalement basé sur la distance, par parité avec le barème
  historique.
- Les frais d'attente et les trois suppléments sont inactifs tant que leurs
  montants officiels ne sont pas renseignés et vérifiés.
- L'historique est lié à la session anonyme du navigateur. Vider les données du
  site efface la session et l'accès à l'historique. Aucune liaison de compte
  n'est proposée.
- Une estimation ne peut recevoir qu'un seul prix réel.
- La CI ne teste pas la base distante, l'interface dans un navigateur ni
  l'accessibilité : les tests RLS distants et l'audit axe restent manuels.
- Les fonctions Edge peuvent subir un démarrage à froid.
