# TaxiPrix TN

Application d'estimation du prix d'une course en taxi individuel en Tunisie.

Ce dépôt est un monorepo :

- `backend/` : API FastAPI (géocodage Nominatim, itinéraire OpenRouteService,
  calcul tarifaire) ;
- `frontend/` : interface React + Vite + TypeScript + Tailwind, carte Leaflet et
  tuiles OpenStreetMap ;
- `stitch_taxiprix_tn_estimator/` : maquettes de référence (mobile et bureau).

## Prérequis

- Python 3.12 recommandé (compatible 3.11+)
- pip
- Node.js 22+ et npm
- Une clé API OpenRouteService pour les estimations d'itinéraire

## Installation et lancement

Depuis la racine du dépôt :

```bash
cd backend
python -m venv .venv
```

Activation de l'environnement virtuel :

```bash
# Git Bash / macOS / Linux
source .venv/Scripts/activate

# PowerShell
.venv\Scripts\Activate.ps1
```

Installation et configuration :

```bash
python -m pip install -r requirements.txt
cp .env.example .env
```

Renseigner au minimum `ORS_API_KEY` dans `backend/.env`, puis lancer l'API :

```bash
uvicorn app.main:app --reload
```

- API : <http://127.0.0.1:8000>
- Documentation Swagger : <http://127.0.0.1:8000/docs>
- Documentation ReDoc : <http://127.0.0.1:8000/redoc>

Sans `ORS_API_KEY`, l'API démarre normalement : `/health`, `/tariffs` et
`/geocode/search` restent disponibles, tandis que `/estimate` renvoie une erreur
503 explicite.

### Frontend

Dans un second terminal, avec l'API lancée :

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Le frontend est servi sur <http://127.0.0.1:5173>. Il appelle l'API définie par
`VITE_API_URL` (voir `frontend/.env.example`, défaut
`http://127.0.0.1:8000`). Toute modification de cette variable nécessite un
redémarrage de Vite.

Vérifications :

```bash
npm run build   # TypeScript strict + build de production
npm run lint    # Oxlint
npm run preview # prévisualisation du build
```

### Recette rapide

1. Lancer le backend puis `npm run dev`.
2. Saisir un départ et une destination à Tunis ; les suggestions viennent du
   géocodage du backend.
3. Cliquer sur « Estimer le prix » : l'itinéraire s'affiche avec la fourchette,
   la distance et la durée. Le détail du calcul est repliable.
4. Consulter `/tarifs` pour les tarifs réellement servis par l'API.

Sans clé ORS, l'étape 3 affiche un message d'erreur français (503). C'est le
comportement attendu tant que `ORS_API_KEY` n'est pas configurée. Le résultat est
conservé dans `sessionStorage` dans l'onglet courant ; l'historique et le bouton
« Enregistrer le trajet » seront activés à l'étape suivante.

## Configuration

Variables disponibles dans `backend/.env` :

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `ORS_API_KEY` | Clé OpenRouteService pour le calcul d'itinéraire | vide |
| `NOMINATIM_USER_AGENT` | User-Agent identifiable imposé par Nominatim | `TaxiPrixTN/0.1` |
| `CACHE_TTL_SECONDS` | Durée de vie du cache de géocodage | `3600` |
| `CORS_ORIGINS` | Origines autorisées, séparées par des virgules | Vite local |
| `LOG_LEVEL` | Niveau de journalisation | `INFO` |
| `TARIFFS_PATH` | Chemin optionnel vers un autre fichier de tarifs | `config/tariffs.json` |
| `APP_NAME`, `APP_VERSION`, `ENVIRONMENT`, `DEBUG` | Métadonnées et mode de l'application | voir `.env.example` |

La clé ORS est stockée dans un `SecretStr` et n'est jamais journalisée. Elle est
envoyée uniquement dans l'en-tête `Authorization` de la requête ORS.

Variables du frontend (`frontend/.env`) :

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `VITE_API_URL` | URL de base de l'API FastAPI | `http://127.0.0.1:8000` |

Les variables `VITE_*` sont publiques : ne jamais y placer de secret.

## Endpoints

| Méthode | Chemin | Description |
| --- | --- | --- |
| `GET` | `/health` | État de l'API |
| `GET` | `/tariffs` | Tarifs et multiplicateurs en vigueur |
| `GET` | `/geocode/search?q=...` | Recherche d'adresses en Tunisie |
| `POST` | `/estimate` | Estimation complète d'une course |

### Géocodage

```bash
curl "http://127.0.0.1:8000/geocode/search?q=Tunis"
```

Réponse :

```json
[
  {
    "label": "Tunis, Tunisie",
    "lat": 36.8065,
    "lon": 10.1815
  }
]
```

Le service utilise Nominatim avec `countrycodes=tn`, `limit=5` et un
`User-Agent` obligatoire. Les requêtes non mises en cache sont espacées d'au
moins une seconde. Les résultats sont conservés en mémoire pendant
`CACHE_TTL_SECONDS`.

### Estimation

```bash
curl -X POST http://127.0.0.1:8000/estimate \
  -H "Content-Type: application/json" \
  -d '{
    "origin": {"lat": 36.8065, "lon": 10.1815},
    "destination": {"lat": 36.8510, "lon": 10.2272},
    "departure_time": "2026-11-16T07:30:00"
  }'
```

Le trajet correspond à Tunis Centre vers l'aéroport Tunis-Carthage. La réponse
dépend du calcul réel OpenRouteService ; sa forme est la suivante :

```json
{
  "price_min": 6254,
  "price_max": 7505,
  "breakdown": {
    "base_fare": 900,
    "distance_part": 5354,
    "waiting_part": 0,
    "surcharges": [],
    "total": 6254
  },
  "distance_km": 9.0,
  "duration_min": 28.0,
  "warnings": [
    "Tarif d'attente non configuré : les frais d'attente ne sont pas inclus.",
    "Le trafic en temps réel n'est pas disponible via OpenRouteService. La durée estimée a été majorée de 40 % (07:00-09:00)."
  ],
  "route_geometry": {
    "type": "LineString",
    "coordinates": [[10.1815, 36.8065], [10.205, 36.83], [10.2272, 36.851]]
  }
}
```

Le body accepte uniquement :

- `origin` et `destination` : coordonnées dans les limites de la Tunisie ;
- `departure_time` : datetime ISO 8601 optionnel. Sans fuseau, l'heure locale de
  Tunisie (UTC+1, sans heure d'été) est utilisée ;
- `force_night_surcharge` : booléen optionnel. `true` force le supplément de
  nuit, `false` le désactive, `null` ou absent active la détection horaire ;
- `force_airport_surcharge` : booléen optionnel. `true` force le supplément
  aéroport, `false` le désactive, `null` ou absent active la détection par zone ;
- `luggage_count` : entier optionnel, `0` par défaut. Un nombre supérieur à zéro
  déclenche le supplément bagages.

`route_geometry` est une géométrie GeoJSON `LineString` dont chaque point suit
l'ordre standard `[longitude, latitude]`.

## Trafic et tarifs

OpenRouteService fournit une durée théorique sans trafic en temps réel. Pour
garder cette limite visible :

- `backend/config/tariffs.json` contient un bloc `traffic_multipliers` modifiable ;
- les plages `07:00-09:00` et `16:30-19:00` appliquent un multiplicateur de durée
  de `1.4` ;
- la fin de plage est exclusive ;
- la durée ajustée est utilisée pour l'estimation et affichée dans
  `duration_min` ;
- chaque réponse `/estimate` contient un avertissement sur cette limite.

Le tarif 2022 étant principalement basé sur la distance, le multiplicateur de
trafic ne modifie pas directement le prix ; il modifie la durée estimée avant
l'appel au calcul tarifaire.

Les montants manipulés par l'API sont des entiers en **millimes**
(1 TND = 1 000 millimes). Le formatage en `6,850 DT` est réalisé côté interface.
Les tarifs ne sont jamais codés en dur et proviennent de
`backend/config/tariffs.json`.

Configuration actuelle des tarifs, datée du 15 décembre 2022 :

- base : 900 millimes ;
- distance : 47 millimes par pas de 79 mètres ;
- attente : non vérifiée (`null`), ignorée avec un avertissement ;
- fourchette : 1,0 à 1,2.

Exemple de référence : 10 000 mètres donnent
`900 + 10 000 / 79 × 47 = 6 849,37`, arrondi à 6 849 millimes, soit une fourchette
de 6 849 à 8 219 millimes.

## Suppléments tarifaires

Le bloc `surcharges` de `backend/config/tariffs.json` décrit trois suppléments,
chacun avec `enabled`, `verified` et `value` :

| Supplément | Valeur attendue | État actuel |
| --- | --- | --- |
| `night` | `percentage`, `start`, `end` | tout à `null`, désactivé, non vérifié |
| `airport` | `amount_millimes` et zones (`lat`, `lon`, `radius_m`) | montant `null`, désactivé, non vérifié |
| `luggage` | `amount_per_bag_millimes` | `null`, désactivé, non vérifié |

Règles d'application :

- un supplément n'est appliqué que si `enabled` vaut `true` et que son montant
  (ou pourcentage) est renseigné ;
- la nuit est détectée avec `departure_time` dans la plage locale, qui peut
  traverser minuit (`22:00-05:00`) ; la fin est exclusive ;
- l'aéroport est détecté si le départ ou la destination se trouve dans le rayon
  d'une zone (Tunis-Carthage, Monastir, Djerba-Zarzis, Sfax-Thyna,
  Enfidha-Hammamet) ;
- les champs `force_*` et `luggage_count` du body permettent de passer outre la
  détection, sans jamais activer un montant absent ;
- la majoration de nuit s'applique au sous-total base + distance + attente,
  avant les suppléments fixes ;
- chaque supplément appliqué apparaît dans `breakdown.surcharges` ;
- si `verified` vaut `false`, la réponse contient un avertissement
  « Supplément non vérifié » ;
- un supplément forcé sans montant configuré renvoie un avertissement
  « non configuré » et ne modifie pas le prix.

Les valeurs actuelles sont volontairement absentes : aucun supplément n'est
appliqué tant que les montants officiels n'ont pas été vérifiés et renseignés.
Les coordonnées et rayons des zones sont modifiables dans le fichier de tarifs.

## Erreurs

Les erreurs des services externes sont converties en réponses JSON
`{"detail": "...", "code": "..."}` avec un message en français :

| Cas | Statut |
| --- | --- |
| Timeout après 10 secondes | `504` |
| Quota Nominatim ou ORS dépassé | `503` |
| ORS non configuré | `503` |
| Clé ORS invalide (401) | `503` |
| Accès ORS refusé ou quota du compte atteint (403) | `503` |
| Aucun itinéraire trouvé | `422` |
| Coordonnées hors Tunisie ou requête invalide | `422` |
| Service externe indisponible ou réponse invalide | `502` |

## Tests

```bash
cd backend
pytest
pytest --cov=app.services.fare --cov-report=term-missing
```

La suite utilise `respx` : aucun appel réseau réel n'est effectué. Les tests
couvrent le cache, le rate limiter, les plages de trafic, les frontières horaires
du supplément de nuit, les trois suppléments (appliqué, désactivé, `verified` ou
valeur `null`), les erreurs 404/429/504, la validation des coordonnées et les deux
appels externes mockés. La couverture de `app/services/fare.py` est de 100 %.

Pour l'appel réel de recette Tunis Centre vers l'aéroport Tunis-Carthage, une clé
ORS valide est nécessaire. Sans elle, l'estimation renvoie volontairement une
erreur 503.

## Structure backend

```text
backend/
  app/
    api/
      dependencies.py      # settings, tarifs et services depuis app.state
      routes.py            # /health, /tariffs, /geocode/search, /estimate
    core/
      config.py            # settings pydantic-settings + CORS
      errors.py            # erreurs métier et statuts HTTP
      http.py              # timeout HTTP partagé (10 s)
      logging.py           # configuration du logging
    models/
      estimate.py          # requêtes, détail tarifaire et réponse finale
      geocoding.py         # résultat Nominatim
      health.py            # réponse /health
      location.py          # validation des coordonnées en Tunisie
      route.py             # itinéraire et géométrie GeoJSON
      tariffs.py           # tarifs, validations et plages de trafic
    services/
      fare.py              # calcul tarifaire pur
      geocoding.py         # Nominatim, cache TTL et rate limiter
      rate_limiter.py      # espacement des appels Nominatim
      route_estimate.py    # orchestration itinéraire + trafic + prix
      routing.py           # OpenRouteService
      tariff_repository.py # chargement de tariffs.json
      traffic.py           # résolution horaire et multiplicateurs
    main.py                # application, CORS, lifespan et handlers
  config/
    tariffs.json
  tests/
  .env.example
  pytest.ini
  requirements.txt
```

## Frontend

### Écrans

| Route | Écran | Contenu |
| --- | --- | --- |
| `/` | Estimer | Carte plein écran, carte flottante avec départ/destination, autocomplétion, position actuelle, inversion |
| `/resultat` | Résultat | Tracé de l'itinéraire, fourchette de prix, distance, durée, détail repliable, avertissements |
| `/historique` | Historique | Structure, filtres désactivés et état vide (logique prévue à l'étape 6) |
| `/tarifs` | Tarifs | Tarifs et multiplicateurs lus depuis `GET /tariffs` |

Toute autre URL redirige vers `/`.

### Structure frontend

```text
frontend/
  src/
    components/          # shell, en-tête, navigation, carte, autocomplétion, états
    hooks/               # debounce, recherche de lieux, tarifs
    pages/               # Estimer, Résultat, Historique, Tarifs
    services/api.ts      # client typé et erreurs françaises
    types/api.ts         # contrat aligné sur le backend
    utils/format.ts      # millimes -> "6,850 DT", distance, durée, horaires
    utils/estimateSession.ts
    App.tsx
    index.css
    main.tsx
  .env.example
  index.html
  vite.config.ts
```

### Choix d'affichage

- Les montants circulent en millimes entiers. L'affichage des montants exacts
  utilise 3 décimales et la virgule française (`6,850 DT`) ; la fourchette est
  arrondie à 0,1 DT (`6,3 – 7,5 DT`).
- L'autocomplétion interroge le backend (400 ms de debounce), jamais Nominatim
  directement.
- Le formulaire permet de forcer les suppléments nuit, aéroport et bagages
  (avec un compteur de bagages). Sans case cochée, la nuit et l'aéroport restent
  détectés automatiquement par le backend.
- Le détail du calcul liste chaque supplément appliqué et l'écran Résultat
  affiche les avertissements « Supplément non vérifié » ou « non configuré ».
- Aucune donnée n'est inventée : l'écran Tarifs reflète l'API (attente et
  suppléments non configurés, aucune surcharge fictive) et l'historique reste un
  état vide.
- Accessibilité : combobox ARIA avec navigation clavier, cibles tactiles d'au
  moins 44 px, contrastes WCAG 2.1 AA, lien d'évitement et erreurs annoncées.
- Dernier résultat conservé dans `sessionStorage`
  (`taxiprix:last-estimate`) ; `/resultat` affiche un état vide sans estimation.

### Limites connues

- Sans `ORS_API_KEY`, `/estimate` renvoie 503 et le résultat ne peut pas être
  produit en conditions réelles.
- « Enregistrer le trajet » est désactivé jusqu'à l'étape historique.
- Le calcul tarifaire reste principalement basé sur la distance ; le
  multiplicateur de trafic ajuste la durée affichée.
