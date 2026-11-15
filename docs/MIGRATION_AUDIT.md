# Audit de migration FastAPI vers Supabase

Date : 2026-11-15
Branche : `migration-supabase`
Sauvegarde : tag Git `legacy-fastapi` (commit de référence `1976a5f`)
Périmètre : `backend/`, `frontend/` et configuration racine.

## 1. Synthèse

TaxiPrix TN est aujourd'hui une application sans état : le backend FastAPI
calcule un itinéraire et un prix, mais ne persiste ni estimation, ni trajet, ni
utilisateur. Aucune couche SQL n'existe dans le dépôt : aucun modèle SQLAlchemy,
aucune migration Alembic, aucun pilote PostgreSQL et aucune base de données.

La migration vers Supabase doit donc :

1. introduire le schéma PostgreSQL, l'authentification anonyme et les politiques
   RLS ;
2. porter le calcul tarifaire et l'orchestration HTTP en TypeScript/Deno sans
   changer les prix ;
3. remplacer les appels FastAPI du frontend par des Edge Functions et des
   requêtes `supabase-js` directes protégées par RLS ;
4. activer l'historique et l'enregistrement de trajet, aujourd'hui factices ;
5. corriger les fragilités listées en section 8.

Le tag `legacy-fastapi` conserve l'implémentation Python intacte jusqu'à la
preuve de parité de la phase 7.

## 2. Architecture existante

```text
Navigateur React 19 / Vite / TypeScript strict
  |
  | HTTP JSON (VITE_API_URL)
  v
FastAPI (Python 3.11/3.12)
  |-- GeocodingService --> Nominatim (countrycodes=tn, limit=5)
  |-- RoutingService  --> OpenRouteService driving-car (10 s timeout)
  |-- apply_traffic_multiplier() --> heure locale Tunisie UTC+1
  |-- estimate_fare() --> calcul pur en millimes
  `-- réponse JSON, aucune écriture
```

Points structurels :

- `backend/` ne contient ni ORM, ni base, ni session utilisateur, ni migration.
- Le frontend conserve la dernière estimation dans `sessionStorage`
  (`taxiprix:last-estimate`), pas côté serveur.
- L'écran Historique est une structure vide ; le bouton « Enregistrer le trajet »
  est désactivé.
- Les tarifs sont chargés une fois au démarrage depuis
  `backend/config/tariffs.json` et gardés en mémoire.
- Les tests utilisent `respx` ; aucun appel réseau réel n'est effectué.

## 3. Inventaire des endpoints FastAPI

| Méthode | Chemin | Entrée | Sortie | Erreurs principales |
| --- | --- | --- | --- | --- |
| `GET` | `/health` | aucune | `{status:"ok", app_name, version, environment}` | aucune erreur métier |
| `GET` | `/tariffs` | aucune | configuration tarifaire complète | `500` si le fichier est illisible ou invalide |
| `GET` | `/geocode/search?q=...` | `q` de 2 à 200 caractères | `[{label, lat, lon}]` (0 à 5 résultats) | `422` validation, `502` réponse invalide ou service indisponible, `503` quota, `504` timeout |
| `POST` | `/estimate` | `origin`, `destination`, options de suppléments | prix, détail, distance, durée, avertissements, géométrie | `422` coordonnées/requête/aucun itinéraire, `502` réponse invalide ou service indisponible, `503` ORS absent/quota/clé refusée, `504` timeout |

### Corps actuel de `POST /estimate`

```json
{
  "origin": {"lat": 36.8065, "lon": 10.1815},
  "destination": {"lat": 36.8510, "lon": 10.2272},
  "departure_time": "2026-11-16T07:30:00",
  "force_night_surcharge": null,
  "force_airport_surcharge": null,
  "luggage_count": 0
}
```

Contraintes Pydantic :

- `extra="forbid"` sur toutes les requêtes et réponses ;
- coordonnées finies et comprises dans les bornes tunisiennes
  (`lat` 30,23 à 37,54 ; `lon` 7,49 à 11,60) ;
- départ et destination distincts ;
- `luggage_count >= 0` ;
- `departure_time` ISO 8601 optionnel, naïf interprété en UTC+1.

### Réponse actuelle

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

## 4. Persistance existante

| Élément | État constaté |
| --- | --- |
| Modèles SQLAlchemy | aucun |
| Migrations Alembic | aucune |
| Base PostgreSQL/SQLite | aucune |
| Utilisateurs ou sessions serveur | aucun |
| Table d'estimations | aucune |
| Table de trajets | aucune |
| Table de limitation de débit | aucune |
| Données historiques à migrer | aucune |

Conséquence pour la phase 1 : le script de migration de données doit documenter
l'absence de lignes historiques et prévoir une archive CSV ou un rattachement à
un utilisateur de service uniquement si des exports externes apparaissent. Il ne
doit inventer aucune estimation ni aucun trajet.

## 5. Logique métier à reproduire

### 5.1 Tarifs actifs

Source : `backend/config/tariffs.json`.

| Paramètre | Valeur |
| --- | --- |
| Devise | `TND` |
| Dernière mise à jour | `2022-12-15` |
| Tarif de base | 900 millimes |
| Pas de distance | 47 millimes par 79 mètres |
| Attente | `null` / `null`, non vérifiée |
| Fourchette | facteurs 1,0 et 1,2 |
| Trafic | 07:00-09:00 et 16:30-19:00, facteur 1,4, fin exclusive |
| Suppléments | nuit, aéroport et bagages tous désactivés, non vérifiés, valeurs `null` |

### 5.2 Formule de prix

1. `distance_part = round_half_up(distance_m / step_meters * step_millimes)`.
2. `waiting_part = 0`. Si l'un des deux champs d'attente est `null`, un
   avertissement français est ajouté.
3. `subtotal = base_fare_millimes + distance_part + waiting_part`.
4. Les suppléments sont calculés puis ajoutés dans l'ordre nuit, aéroport,
   bagages. Le total des suppléments est ajouté au sous-total.
5. `price_min = round_half_up(total * range_factor_min)`.
6. `price_max = round_half_up(total * range_factor_max)`.

L'arrondi est un arrondi commercial demi-supérieur (`Decimal` +
`ROUND_HALF_UP`). Il ne doit pas être remplacé par `Math.round` en TypeScript :
une implémentation explicite ou une bibliothèque décimale est nécessaire.

### 5.3 Trafic

- Heure de départ naïve interprétée en UTC+1 ; heure avec fuseau convertie en
  UTC+1. Aucun changement d'heure (règle tunisienne depuis 2009).
- Le premier intervalle correspondant s'applique. Début inclus, fin exclue.
- `duration_s = round(duration_s * multiplier, 3)`.
- La durée ajustée est ensuite convertie en minutes.
- Le prix dépend de la distance, pas de la durée ; le multiplicateur ne modifie
  donc pas directement le prix.
- Chaque réponse ajoute un avertissement indiquant l'absence de trafic temps
  réel, avec la plage et la majoration, ou l'absence de multiplicateur.

### 5.4 Supplément de nuit

- Appliqué si `enabled=true`, `percentage`, `start` et `end` sont renseignés,
  puis si l'heure locale est dans la plage ou si
  `force_night_surcharge=true`.
- La plage peut traverser minuit. Exemple : 22:00-05:00 ; 22:00 inclus,
  05:00 exclu, 21:59 exclu, 04:59 inclus.
- Montant : `round_half_up(subtotal * percentage / 100)`.
- Libellé : `Supplément de nuit (HH:MM-HH:MM)`.
- Si `verified=false`, avertissement `Supplément non vérifié : ...`.
- Si le supplément est forcé mais non configuré, aucun montant n'est appliqué et
  un avertissement « non configuré » est ajouté.

### 5.5 Supplément aéroport

- Zones actuelles : Tunis-Carthage, Monastir Habib Bourguiba, Djerba-Zarzis,
  Sfax-Thyna et Enfidha-Hammamet, rayon de 3 000 m.
- Détection si l'origine ou la destination est à une distance haversine
  inférieure ou égale au rayon. Constante : 6 371 000 m.
- Montant fixe appliqué une seule fois.
- Libellé avec le nom de la zone si une zone est détectée, sinon
  `Supplément aéroport`.
- Mêmes règles de configuration, de forçage et d'avertissement que la nuit.

### 5.6 Supplément bagages

- Appliqué si `enabled=true`, `amount_per_bag_millimes` non nul et
  `luggage_count > 0`.
- Montant : `luggage_count * amount_per_bag_millimes`.
- Libellé singulier ou pluriel :
  `Supplément bagages (1 bagage)` ou `Supplément bagages (2 bagages)`.
- Un compteur positif avec un supplément non configuré produit un avertissement,
  même sans forçage explicite.

### 5.7 Valeurs de production

Les trois suppléments de production restent désactivés, non vérifiés et sans
montant. Aucun cas de test ne peut modifier cette règle : les montants 10 %, 500
millimes et 250 millimes présents dans les golden cases sont des données de test
pytest, pas des tarifs officiels.

## 6. Services externes et configuration

### 6.1 Variables backend

| Variable | Rôle | Défaut | Sensibilité |
| --- | --- | --- | --- |
| `ORS_API_KEY` | Clé OpenRouteService | vide | secret |
| `NOMINATIM_USER_AGENT` | User-Agent identifiable | `TaxiPrixTN/0.1` | publique |
| `CACHE_TTL_SECONDS` | Durée du cache géocodage | `3600` | publique |
| `CORS_ORIGINS` | Origines autorisées | Vite local | publique |
| `LOG_LEVEL` | Niveau de logs | `INFO` | publique |
| `TARIFFS_PATH` | Chemin alternatif des tarifs | `config/tariffs.json` | publique |
| `APP_NAME`, `APP_VERSION`, `ENVIRONMENT`, `DEBUG` | Métadonnées | voir `.env.example` | publique |

La clé ORS est un `SecretStr`, n'est jamais journalisée et part uniquement dans
l'en-tête `Authorization` vers OpenRouteService.

### 6.2 Nominatim

- `GET https://nominatim.openstreetmap.org/search`.
- Paramètres : `q`, `format=jsonv2`, `countrycodes=tn`, `limit=5`,
  `addressdetails=0`.
- En-têtes : `User-Agent` obligatoire, `Accept-Language: fr`.
- Cache TTL mémoire de 256 entrées maximum, clé normalisée en minuscules.
- Limiteur interne d'une requête non cachée par seconde, par processus.
- Aucune limitation par utilisateur.

### 6.3 OpenRouteService

- `POST https://api.openrouteservice.org/v2/directions/driving-car/geojson`.
- Corps : deux coordonnées `[lon, lat]`, `instructions=false`.
- Réponse validée : première feature, `distance > 0`, `duration > 0`,
  géométrie `LineString` d'au moins deux points.
- Timeout de 10 secondes.
- Statuts traduits : 401, 403/429, 404, 5xx et autres 4xx.
- Aucune clé configurée : l'application démarre, `/estimate` renvoie `503`.

## 7. Correspondance avant/après

| Avant | Après Supabase | Détails |
| --- | --- | --- |
| `GET /health` | Plateforme Supabase et éventuel endpoint de diagnostic | Le frontend ne consomme pas `/health` ; la disponibilité est vérifiée par la connexion Supabase et les tests Edge Function. |
| `GET /tariffs` | `supabase.from('tariffs').select(...).eq('is_active', true).single()` | Lecture publique, écriture client interdite par RLS ; une seule ligne active. |
| `GET /geocode/search` | Edge Function `geocode` (`GET ?q=`) | Validation, cache TTL, limite par utilisateur, appel ORS Geocoding avec `boundary.country=TN` et `size=5`. |
| `POST /estimate` | Edge Function `estimate` (`POST`) | JWT vérifié, tarif actif lu côté serveur, ORS directions, calcul TypeScript, insertion via service role. |
| `sessionStorage` | Tables `estimates` et `trips` | Lecture et suppression par propriétaire via RLS ; insertion d'estimation uniquement par la fonction. |
| Aucun historique | `getHistory(page)` via `supabase-js` | Pagination des estimations et trajets du propriétaire. |
| Aucun enregistrement | `saveTrip()` avec prix réel | Insertion d'un trajet rattaché à une estimation possédée. |
| Aucun utilisateur | Auth anonyme | Session persistée et renouvelée ; aucune donnée partagée entre navigateurs. |
| Aucune limitation de débit | Table `api_rate_limits` | Accès client interdit ; lecture/écriture via service role dans les Edge Functions. |
| `VITE_API_URL` | `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` | Seule la clé anonyme est exposée ; `service_role` reste serveur. |

### Nouvelles tables prévues

- `tariffs` : configuration tarifaire versionnée, une seule ligne active.
- `estimates` : résultat d'estimation, propriétaire, entrées, géométrie,
  avertissements et liaison facultative à un trajet.
- `trips` : trajet enregistré par l'utilisateur, prix réel et référence à
  l'estimation.
- `api_rate_limits` : compteurs par utilisateur et par action, inaccessibles au
  client.

Les colonnes exactes seront fixées en phase 1 à partir de cet audit, sans perte
de données puisqu'il n'existe aucune ligne historique.

## 8. Anomalies, dette technique et risques

### Sécurité

| ID | Constat | Risque | Correction prévue |
| --- | --- | --- | --- |
| S1 | Aucune authentification ni isolation des données | Toute personne peut appeler les endpoints ; aucune notion de propriétaire | Auth anonyme, JWT vérifié, RLS et propriétaire `auth.uid()` |
| S2 | CORS autorise toutes les méthodes et tous les en-têtes | Surface d'attaque élargie si une origine est mal configurée | Liste d'origines stricte, méthodes `GET/POST/OPTIONS`, en-têtes explicites, refus de `*` |
| S3 | Aucune limite par utilisateur sur le géocodage et l'estimation | Coût ORS et abus de quota | Table `api_rate_limits` et limitation dans chaque Edge Function |
| S4 | Clé `service_role` absente aujourd'hui, mais nécessaire demain | Fuite catastrophique si exposée au frontend | Usage exclusif côté Edge Function, jamais dans `VITE_*` ni dans une réponse |
| S5 | Les erreurs de validation Pydantic ne suivent pas le format `{detail, code}` | Messages parfois en anglais et contrat d'erreur instable | Validation TypeScript explicite et erreurs françaises `{detail, code}` |
| S6 | Géométrie ORS non bornée | Réponse ou stockage volumineux | Validation du type et nombre maximal de points avant stockage |
| S7 | Aucun identifiant de requête ni journal structuré | Diagnostic difficile sans exposer de données | Logs structurés sans clé ni coordonnées complètes |
| S8 | Les libellés et coordonnées seront stockés dans l'historique | Données potentiellement personnelles | RLS stricte, suppression par propriétaire, pas d'accès public |

### Robustesse et bugs latents

| ID | Constat | Impact | Correction prévue |
| --- | --- | --- | --- |
| B1 | `waiting_part` reste toujours à 0 même si les champs d'attente sont renseignés | Un tarif d'attente futur serait ignoré silencieusement | Reproduire d'abord le comportement actuel documenté, puis test explicite ; ne pas inventer de règle |
| B2 | `GET /tariffs` peut renvoyer `500` sans code stable | Contrat d'erreur incohérent | Erreur française avec code stable |
| B3 | Le limiteur Nominatim est par processus et le cache est mémoire | Plusieurs instances peuvent dépasser 1 requête/seconde ; cache perdu au redémarrage | Cache et limite centralisés ou déportés vers ORS Geocoding |
| B4 | Une requête `q` composée d'espaces passe la validation de longueur | Appel externe inutile | Validation après `trim`, longueur minimale réelle |
| B5 | Le calcul ne dépend pas de la durée | Le multiplicateur de trafic ne modifie que l'affichage | Comportement conservé et documenté ; aucun changement de prix inventé |
| B6 | Aucun test frontend automatisé dans le dépôt | Régressions visuelles et d'accessibilité possibles | Build, lint et parcours de recette documentés ; CI en phase 6 |
| B7 | Les types frontend dupliquent les modèles backend | Dérive possible pendant la migration | Types TypeScript partagés alignés sur le schéma Supabase |
| B8 | `sessionStorage` est modifiable par l'utilisateur | Résultat affiché non fiable | L'historique serveur devient la source de vérité |
| B9 | L'historique et l'enregistrement sont inactifs | Fonctionnalité produit incomplète | Phase 4 : historique paginé, suppression et prix réel |
| B10 | Aucun contrôle de taille du corps des requêtes | Requêtes coûteuses | Schéma strict et limites de taille dans les fonctions |

### Accessibilité et interface

- L'interface actuelle est entièrement française, avec combobox ARIA, cibles de
  44 px minimum et focus visible.
- Les erreurs sont annoncées, mais le chargement de l'historique et les états de
  pagination restent à construire.
- Aucun audit axe automatisé n'est intégré au dépôt ; les vérifications ont été
  manuelles.
- La phase 5 doit refaire l'audit sur chaque écran, y compris les nouveaux états
  Historique et l'enregistrement.

### Documentation et exploitation

- `README.md` et `AGENTS.md` décrivent FastAPI ; ils devront être réécrits en
  phase 6 puis nettoyés en phase 7.
- Aucun workflow CI, aucune procédure de déploiement et aucun fichier
  `vercel.json`.
- Aucun projet Supabase distant n'est lié ; la vérification locale utilise
  Docker et la CLI Supabase.
- `ORS_API_KEY` n'est pas disponible localement : les tests restent mockés et la
  recette réelle sera limitée tant que la clé n'est pas fournie.

## 9. Golden cases

Fichier : `supabase/functions/_shared/fixtures/golden_cases.json`.
Génération : script temporaire exécutant directement
`build_route_estimate()`, `estimate_fare()` et `apply_traffic_multiplier()` du
backend Python. Les valeurs attendues sont donc l'oracle exact, pas une
réécriture manuelle.

22 cas couvrent :

- référence 10 km hors pointe : 6 849 à 8 219 millimes ;
- trajet mocké de 9 km à 07:30 : 6 254 à 7 505 millimes, 28 minutes ;
- débuts et fins des plages de pointe (07:00, 09:00, 16:30, 19:00) ;
- très longue distance (1 000 km) ;
- attente nulle et arrondi demi-supérieur ;
- nuit : 21:59, 22:00, 04:59, 05:00, plage sans traversée de minuit, forçage,
  supplément vérifié ;
- aéroport : origine ou destination dans la zone, hors zone ;
- bagages : deux bagages ;
- cumul nuit + aéroport + bagages : 2 950 millimes ;
- tarifs de production avec suppléments forcés mais non configurés : aucun
  supplément appliqué.

Chaque cas est autonome : distance, durée, heure de départ, coordonnées, options,
configuration tarifaire complète et résultat attendu (prix, détail, distance,
durée, avertissements). Les montants de suppléments sont explicitement des
fixtures pytest.

## 10. Plan de migration

| Phase | Livrable | Preuve attendue |
| --- | --- | --- |
| 0 | Audit, tag et golden cases | Document présent, tag `legacy-fastapi`, 22 cas cohérents avec pytest |
| 1 | Schéma, RLS, seed tarifaire | `supabase db reset`, preuve d'isolation entre deux utilisateurs |
| 2 | Calcul TypeScript pur | Tous les golden cases identiques, couverture `fare.ts` ≥ 90 % |
| 3 | Edge Functions geocode et estimate | Tests Deno mockés et appel local réel |
| 4 | Frontend Supabase | Parcours complet estimation → historique → prix réel |
| 5 | Corrections globales | Chaque anomalie de cet audit traitée ou documentée |
| 6 | Documentation, CI, déploiement | CI verte, README et guides complets |
| 7 | Suppression de FastAPI | Recherche globale sans trace, tag de sauvegarde conservé |

## 11. Critères de parité

- Mêmes prix en millimes pour les 22 golden cases.
- Mêmes libellés français de suppléments et d'avertissements.
- Même interprétation UTC+1 et mêmes frontières horaires.
- Même règle de non-application des suppléments de production non vérifiés.
- Validation stricte des coordonnées tunisiennes et des corps de requête.
- Erreurs françaises avec code stable.
- Aucun secret dans le dépôt, les réponses ou les logs.
- Isolation RLS prouvée pour les estimations, les trajets et les tarifs.

## 12. Corrections de la phase 5

Audit rejoué le 2026-11-15 après la migration frontend. Les vérifications
automatisées disponibles passent : `npm run lint` (0 avertissement, 0 erreur),
`npm run build` (TypeScript strict + Vite) et 102 tests Deno. Aucun Supabase
local, Docker, navigateur automatisé ni clé ORS n'est disponible dans cet
environnement : `supabase db reset`, `supabase test db` et le parcours distant
restent à exécuter sur le projet de l'utilisateur.

| Point | Correction appliquée |
| --- | --- |
| S6 – géométrie ORS non bornée | Maximum de 20 000 points, coordonnées finies, contrainte SQL `estimates_route_geometry_max_points` |
| S8 – tarifs historiques exposés | La politique RLS ne rend visibles que les lignes `active = true` |
| S3 – compteurs de débit non purgés | `consume_rate_limit()` supprime les fenêtres de plus d'un jour avant incrément |
| CORS | Origines strictes sans `*`, méthodes `GET/POST/OPTIONS`, en-têtes explicites, refus 403 |
| Secrets | Aucun secret suivi par Git ; contrôle des clés, refus de `service_role` dans le client, validation HTTPS de l'URL Supabase |
| Coût ORS | Les tarifs sont validés avant l'appel de routage, pour éviter un appel facturé si la configuration est absente |
| Entrées | Bornes de corps, labels, bagages, prix réel, notes, recherche et longueur de géométrie validées côté client et serveur |
| Bug de session | Le prix réel enregistré est aussi persisté dans `sessionStorage`, donc un retour sur `/resultat` n'affiche plus le formulaire |
| Session expirée | Les erreurs Edge 401/429/5xx affichent un message français au lieu du message brut de la passerelle |
| Performance | Leaflet et `react-leaflet` sont chargés à la demande : le bundle initial passe de 724 kB à 569 kB (162 kB gzip), la carte dans un chunk de 157 kB |
| Accessibilité | Prix réel relié à son aide et à son erreur (`aria-describedby`, `aria-invalid`), combobox avec `aria-haspopup`, cibles de 44 px conservées |
| RLS | Le test pgTAP compte désormais 18 assertions, dont l'invisibilité des tarifs inactifs et l'unicité du trajet par estimation |

Deux limites restent volontairement inchangées : le calcul du prix ne dépend
toujours pas de la durée (parité avec FastAPI) et `waiting_part` reste à zéro
tant que les tarifs d'attente officiels ne sont pas renseignés.

## 13. Documentation et CI de la phase 6

Livrables ajoutés le 2026-11-15 :

| Fichier | Contenu |
| --- | --- |
| `README.md` | Architecture Supabase avec diagramme Mermaid, API, données, sécurité, tests, structure et limites |
| `docs/SETUP.md` | Création du projet, Auth anonyme, liens CLI, migrations, seed, secrets, déploiement sans Docker, vérifications 401/API, recette et RLS |
| `docs/DEPLOY.md` | Production Supabase + Vercel, CORS, ordre de livraison, contrôles, rollback et checklist |
| `.github/workflows/ci.yml` | `npm ci`, lint, build TypeScript/Vite, `deno check` et 102 tests Deno |
| `frontend/.env.example` | Deux variables publiques uniquement, sans secret |
| `supabase/tests/rls_isolation.sql` | Commande distante `supabase test db --remote` documentée |

La CI ne nécessite ni Docker, ni Supabase local, ni secret : elle valide
uniquement les contrats compilables et les tests sans réseau. Les tests pgTAP,
la recette OpenRouteService et l'audit axe restent des vérifications manuelles
sur le projet Supabase lié.

Vérification locale de la phase 6 : `npm run lint` retourne 0 avertissement et
0 erreur ; `npm run build` réussit ; `deno check` passe sur les deux entrypoints
et les tests ; `deno test --allow-read supabase/functions/tests` retourne
102 tests réussis. Le projet Supabase distant n'étant pas lié dans cet
environnement, `supabase test db --remote` et le parcours réel restent à
exécuter avec les commandes de `docs/SETUP.md`.
