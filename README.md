<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&amp;color=0:1A2238,55:24304F,100:0F1628&amp;height=235&amp;section=header&amp;text=TaxiPrix%20TN&amp;fontSize=70&amp;fontColor=FFC107&amp;fontAlignY=36&amp;desc=Le%20prix%20d%27une%20course%2C%20avant%20de%20monter&amp;descAlignY=58&amp;descSize=17&amp;animation=fadeIn" width="100%" alt="TaxiPrix TN" />

[![Application en ligne](https://img.shields.io/badge/LIVE-taxiprix--tn.vercel.app-FFC107?style=for-the-badge&labelColor=1A2238&logo=vercel&logoColor=FFC107)](https://taxiprix-tn.vercel.app/)
![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=1A2238&labelColor=1A2238)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white&labelColor=1A2238)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%C2%B7%20Postgres%20%C2%B7%20Edge-3ECF8E?style=for-the-badge&logo=supabase&logoColor=1A2238&labelColor=1A2238)
![Deno](https://img.shields.io/badge/Deno-2-000000?style=for-the-badge&logo=deno&logoColor=white&labelColor=1A2238)

<br/>

<img src="https://readme-typing-svg.demolab.com?font=Inter&amp;weight=600&amp;size=19&amp;pause=900&amp;color=1A2238&amp;center=true&amp;vCenter=true&amp;width=680&amp;lines=Estimez+votre+course+en+dinars+tunisiens.;Bar%C3%A8me+officiel+%C2%B7+multiplicateurs+horaires.;Distance+%C2%B7+dur%C3%A9e+%C2%B7+suppl%C3%A9ments+v%C3%A9rifi%C3%A9s." alt="Estimez votre course en dinars tunisiens" />

<br/>

**TaxiPrix TN** estime le prix d'une course en taxi individuel en Tunisie. Choisissez
un départ et une destination : l'application calcule l'itinéraire, applique le barème
officiel et les multiplicateurs horaires, puis affiche une fourchette en dinars
tunisiens — et vous pouvez enregistrer le prix réellement payé.

</div>

<p align="center">
  <img src="docs/screenshots/estimator.png" alt="Estimation d'une course Tunis Centre → Aéroport Tunis-Carthage" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/estimator-mobile.png" width="23%" alt="Version mobile de l'estimateur" />
  <img src="docs/screenshots/tarifs.png" width="75%" alt="Page des tarifs officiels" />
</p>

## Fonctionnalités

| | |
| :-- | :-- |
| **Estimation par adresse**<br/>Autocomplétion, position GPS et inversion du trajet en un bouton. | **Carte interactive**<br/>Départ et destination au clic, repères déplaçables, géocodage inverse pour une adresse lisible. |
| **Prix transparent**<br/>Fourchette, distance, durée, détail du calcul et avertissements à chaque estimation. | **Barème officiel**<br/>Tarifs lus en base, jamais codés en dur. Pointe, nuit, aéroport et bagages configurables. |
| **Prix réel payé**<br/>Enregistrez ce que vous avez réellement payé, au plus un trajet par estimation. | **Historique**<br/>Courses paginées, recherche par adresse, statistiques et suppression. |
| **Session anonyme**<br/>Aucune inscription : une session isolée par navigateur, protégée par RLS. | **Mobile-first**<br/>Interface entièrement française, responsive, accessible au clavier. |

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
| :-- | :-- | :-- |
| Interface | React 19, Vite, TypeScript strict, Tailwind CSS v4 | SPA responsive en français |
| Authentification | Supabase Auth | Session anonyme persistée par navigateur |
| API métier | Supabase Edge Functions (Deno 2) | Géocodage, routage, tarification, persistance |
| Base | PostgreSQL + RLS | Tarifs, estimations, trajets, compteurs de débit |
| Cartographie | Leaflet, react-leaflet, tuiles OSM | Sélection des lieux et tracé |

Le calcul tarifaire est une fonction pure en TypeScript, sans accès HTTP ni fichier.
Les Edge Functions authentifient le JWT, appliquent une limite de débit, chargent le
tarif actif, appellent OpenRouteService et enregistrent l'estimation avec le client
`service_role`. Le frontend ne peut jamais insérer ni modifier une estimation.

## Démarrage rapide

Prérequis : Node.js 22+, un projet Supabase, une clé OpenRouteService. Aucun Supabase
local ni Docker n'est nécessaire.

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push --remote --include-seed
npx supabase secrets set ORS_API_KEY=<cle> ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
npx supabase functions deploy geocode estimate --remote --use-api

cd frontend
cp .env.example .env      # VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
npm ci
npm run dev
```

Activez auparavant **Anonymous sign-ins** dans **Authentication → Sign In / Providers**.
Guide détaillé : [`docs/SETUP.md`](docs/SETUP.md) · Mise en production :
[`docs/DEPLOY.md`](docs/DEPLOY.md).

## API

| Endpoint | Rôle |
| :-- | :-- |
| `GET /functions/v1/geocode?q=...` | Recherche d'adresses en Tunisie, cinq résultats max. |
| `GET /functions/v1/geocode?lat=...&lon=...` | Géocodage inverse pour un point choisi sur la carte. |
| `POST /functions/v1/estimate` | Itinéraire `driving-car`, barème actif, estimation persistée. |

Sans JWT, la passerelle Supabase renvoie `401`. Les erreurs applicatives suivent
`{"detail": "...", "code": "..."}` avec un message en français : `403` CORS, `429`
limite de débit, `422` corps invalide ou coordonnées hors Tunisie, `503` clé ORS ou
configuration, `502`/`504` service externe. Limites : 120 géocodages puis
20 estimations par minute et par utilisateur.

## Données et tarifs

- **1 TND = 1 000 millimes.** Les montants restent entiers dans l'API et la base ; seul `frontend/src/utils/format.ts` produit `6,850 DT`.
- Tarif de référence du **15 décembre 2022** : `900` millimes de base, puis `47` millimes par pas de `79` mètres ; fourchette `1.0` à `1.2`.
- Pointe `07:00–09:00` et `16:30–19:00` : multiplicateur de **durée** `1.4`, fin exclusive.
- Suppléments de la décision ministérielle du 14 décembre 2022 : nuit `+50 %` (21:00–05:00), aéroport `+4 500` millimes au départ d'une station, bagages `1 000` millimes par pièce volumineuse.
- L'attente reste à zéro tant que son tarif officiel n'est pas vérifié. Aucun montant n'est deviné.
- Tables : `tariffs` (lecture des lignes actives), `estimates` et `trips` (RLS par utilisateur), `api_rate_limits` (aucun accès client).

## Sécurité

- RLS actif sur les quatre tables : chaque navigateur ne voit que ses estimations et ses trajets.
- Insertion d'estimation réservée à l'Edge Function en `service_role` ; aucun `INSERT` client.
- `ORS_API_KEY` et la clé `service_role` vivent uniquement dans les secrets Supabase, jamais dans le bundle ni les logs.
- CORS sur origines exactes de `ALLOWED_ORIGINS`, jamais `*`.
- Corps, labels, prix réels et géométries bornés côté serveur.

## Tests et CI

```bash
npx --yes deno test --allow-read supabase/functions/tests          # 109 tests, sans réseau
npx --yes deno check --node-modules-dir=auto supabase/functions/estimate/index.ts supabase/functions/geocode/index.ts
cd frontend && npm ci && npm run lint && npm run build

# RLS et contraintes sur le projet lié
npx supabase db query --remote --yes --file supabase/tests/rls_isolation.sql
```

Les 22 golden cases reproduisent l'oracle tarifaire historique, montant par montant,
et le test pgTAP couvre 18 assertions d'isolation et d'unicité.

<details>
<summary><b>Structure du dépôt</b></summary>

```text
frontend/          React SPA (pages, carte, formulaires, services, utils)
supabase/          migrations, seed, Edge Functions, tests pgTAP
docs/              SETUP.md · DEPLOY.md
scripts/           rapport d'archive, sans écriture Supabase
stitch_.../        maquettes de référence (mobile et bureau)
.github/           CI : lint, build, deno check et tests
```
</details>

<details>
<summary><b>Limites connues</b></summary>

- OpenRouteService ne fournit pas le trafic en temps réel : la pointe ajuste la durée estimée, pas directement le prix.
- Le prix reste principalement basé sur la distance, par parité avec le barème historique.
- L'historique est lié à la session anonyme du navigateur. Vider les données du site efface l'accès à l'historique.
- Une estimation ne peut recevoir qu'un seul prix réel.
- Les fonctions Edge peuvent subir un démarrage à froid.
</details>

<div align="center">
  <br/>
  <img src="https://capsule-render.vercel.app/api?type=waving&amp;color=0:0F1628,50:24304F,100:1A2238&amp;height=130&amp;section=footer" width="100%" alt="" />
  <sub>Projet de <a href="https://github.com/Skander-Bardaoui">Skander Bardaoui</a> · <a href="https://skander-bardaoui.netlify.app/">Portfolio</a> · <a href="https://www.linkedin.com/in/skander-bardaoui-b916091a5/">LinkedIn</a></sub>
</div>
