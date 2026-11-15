# Contexte du projet TaxiPrix TN

## Produit

TaxiPrix TN estime le prix d'une course en taxi individuel en Tunisie a partir
d'un point de depart et d'une destination. Les Edge Functions recherchent les
adresses, calculent l'itineraire routier, appliquent les multiplicateurs horaires
puis estiment une fourchette de prix en dinars tunisiens (TND).

## Monorepo

- `supabase/` : configuration, migrations, seed, Edge Functions et tests pgTAP.
  C'est le backend actif.
- `frontend/` : interface React 19 + Vite + TypeScript strict + Tailwind CSS v4.
- `docs/` : audit de migration, installation et deploiement.
- `backend/` : ancienne API FastAPI, conservee jusqu'a la phase 7 et plus appelee
  par l'interface.
- `stitch_taxiprix_tn_estimator/` : maquettes HTML et captures de reference
  (variantes mobile et bureau pour les quatre ecrans).

## Regles produit et techniques

- Toute l'interface utilisateur est en francais.
- Le code, les noms de variables, les noms de fonctions et les commentaires sont
  en anglais.
- Devise : dinar tunisien (TND).
- Les montants sont stockes en millimes entiers dans le code et l'API
  (1 TND = 1 000 millimes) pour eviter les erreurs de flottants.
- Les montants sont formates cote affichage sous la forme `6,850 DT`.
- Les tarifs ne sont jamais codes en dur dans la logique metier : ils vivent dans
  la table `tariffs`, alimentee par `supabase/seed.sql`.
- Le calcul tarifaire est une fonction pure, sans acces HTTP ni acces fichier.
- Les handlers restent minces : validation stricte, dependances injectees, appel
  des services.
- Le typage TypeScript et Python est explicite et strict.
- Les cles API ne doivent jamais etre journalisees ni exposees dans une reponse.
  La cle ORS vit uniquement dans les secrets Supabase et part dans l'en-tete
  `Authorization` vers OpenRouteService.
- Les champs d'attente peuvent etre `null` ; dans ce cas l'attente est ignoree et
  un avertissement est renvoye dans la reponse.
- Les tests ne doivent jamais effectuer d'appel reseau reel : le `fetch` ORS est
  mocke, comme Supabase.

## Architecture backend historique

Cette section decrit l'ancienne API FastAPI, encore presente jusqu'a la phase 7
mais plus appelee par le frontend. L'architecture active est documentee dans
`README.md` et `docs/SETUP.md`.

```text
backend/
  app/
    api/
      dependencies.py      # settings, tarifs et services depuis app.state
      routes.py            # 4 endpoints HTTP
    core/
      config.py            # settings pydantic-settings + CORS
      errors.py            # ServiceError et sous-classes avec statuts HTTP
      http.py              # HTTP_TIMEOUT_SECONDS = 10
      logging.py           # configuration du logging
    models/
      estimate.py          # EstimateRequest, FareEstimate, EstimateResponse
      geocoding.py         # GeocodeResult
      health.py            # HealthResponse
      location.py          # Coordinates, bornes Tunisie
      route.py             # RouteResult, RouteGeometry GeoJSON
      tariffs.py           # Tariffs, TrafficMultiplier, suppléments et zones
    services/
      fare.py              # estimate_fare() pur, suppléments, arrondi demi-superieur
      geocoding.py         # Nominatim + TTLCache + AsyncRateLimiter
      rate_limiter.py      # 1 requete/seconde pour Nominatim
      route_estimate.py    # orchestration trafic + tarif + geometrie
      routing.py           # OpenRouteService driving-car
      tariff_repository.py # chargement et validation de tariffs.json
      traffic.py           # heure locale Tunisie et multiplicateur
    main.py                # lifespan, clients HTTP, CORS, handlers
  config/
    tariffs.json
  tests/
  .env.example
  pytest.ini
  requirements.txt
```

## Architecture frontend

```text
frontend/
  src/
    components/
      AppShell.tsx         # skip link, header, outlet, footer, bottom nav
      AppHeader.tsx        # en-tete mobile/bureau et navigation
      BottomNav.tsx        # navigation mobile (Estimer, Tarifs, Historique)
      AppFooter.tsx        # pied de page bureau, attributions OSM/ORS
      Logo.tsx
      MapView.tsx          # Leaflet, tuiles OSM, marqueurs, trace, controles
      PlaceAutocomplete.tsx# combobox ARIA, debounce 400 ms, position GPS
      ErrorAlert.tsx       # erreur francaise avec reessai optionnel
      Spinner.tsx
      Skeleton.tsx
    hooks/
      useDebounce.ts
      useGeocodeSearch.ts  # recherche annulable et etat derive
      useSession.ts        # session anonyme Supabase, persistance, expiration
      useTariffs.ts
    pages/
      EstimatePage.tsx     # carte, formulaire, forcage des suppléments
      ResultPage.tsx       # carte, detail et enregistrement du prix reel
      HistoryPage.tsx      # estimations paginees, recherche, statistiques
      TariffsPage.tsx      # tarif actif lu dans la table Supabase
    services/
      api.ts               # Edge Functions, PostgREST, erreurs francaises
      supabase.ts          # client Supabase, session anonyme, config VITE_*
      errors.ts            # ApiError, AbortError et messages francais
    types/
      api.ts               # contrats tapes (estimation, tarifs, historique)
    utils/
      format.ts            # TND, distance, duree, horaires
      estimateSession.ts   # sessionStorage du dernier resultat
    App.tsx                # BrowserRouter et routes
    index.css              # tokens Tailwind et integration Leaflet
    main.tsx
  .env.example
  index.html
  vercel.json              # reecriture SPA
  vite.config.ts
```

Routes : `/` (Estimer), `/resultat`, `/historique`, `/tarifs`. Toute autre URL
redirige vers `/`.

## Logique metier Edge Functions

```text
supabase/functions/
  _shared/
    types.ts        # contrats TypeScript (tarifs, reponses, ORS, Supabase)
    errors.ts       # AppError et sous-classes, messages francais, codes stables
    cors.ts         # ALLOWED_ORIGINS sans « * », preflight 204/403
    datetime.ts     # heure locale Tunisie UTC+1, plages traversant minuit
    validation.ts   # body /estimate, tarifs, requete et reponse de geocodage
    fare.ts         # estimateFare() pur, equivalent Python verifie
    fixtures/golden_cases.json
  tests/
    asserts.ts helpers.ts fare_test.ts datetime_test.ts
    validation_test.ts cors_test.ts errors_test.ts
```

Regles :

- `fare.ts` est une fonction pure, sans HTTP, fichier ni acces Supabase.
- Les calculs decimaux utilisent des `BigInt` pour reproduire exactement
  `Decimal` + `ROUND_HALF_UP` de Python et l'arrondi demi-pair des durees.
- Tout ajout de regle metier doit d'abord passer les 22 golden cases, puis
  AJOUTER un test de limite. Une baisse de couverture sous 90 % sur `fare.ts`
  bloque la phase.
- L'heure de depart sans fuseau est lue en heure tunisienne UTC+1, sans heure
  d'ete. Les plages de nuit peuvent traverser minuit.
- Les montants restent des entiers de millimes. Aucune valeur de supplement non
  verifiee n'est inventee : `enabled=false`, `verified=false`, montant `null`.

## Edge Functions

- `GET /functions/v1/geocode?q=...` : JWT obligatoire (session anonyme acceptee),
  120 requetes par minute et par utilisateur, cache memoire TTL 3600 s
  (`GEOCODE_CACHE_TTL_SECONDS`), puis ORS geocoding
  `boundary.country=TN`, `size=5`, `lang=fr`. Seuls les resultats tunisiens sont
  renvoyes.
- `POST /functions/v1/estimate` : JWT obligatoire, 20 requetes par minute et par
  utilisateur, tarif actif lu dans PostgreSQL, ORS `driving-car` avec timeout de
  10 s, calcul `estimateFare`, insertion de l'estimation avec le role de
  service, reponse `{estimate_id, price_min, price_max, breakdown, distance_km,
  duration_min, warnings, route_geometry}`.
- Le controle de debit passe par `consume_rate_limit()` en service_role. Aucun
  client ne peut lire `api_rate_limits` ni executer la fonction.
- Secrets attendus : `ORS_API_KEY`, `ALLOWED_ORIGINS` (jamais `*`),
  `GEOCODE_CACHE_TTL_SECONDS` (optionnel). `SUPABASE_URL`, `SUPABASE_ANON_KEY` et
  `SUPABASE_SERVICE_ROLE_KEY` sont injectes par Supabase. Aucune cle ni aucun
  corps de requete n'est journalise.
- `verify_jwt = true` pour les deux fonctions dans `supabase/config.toml`.
- Reponses d'erreur : `{detail: "message francais", code: "..."}` avec 400/401/
  403/405/413/422/429/500/502/503/504 selon la cause.

## Regles frontend

- Interface 100 % francaise, y compris les erreurs et les etats vides.
- TypeScript strict, aucun `any`, composants reutilisables et typés.
- Couleurs de la maquette : jaune taxi `#FFC107`, bleu nuit `#1A2238`, canvas
  `#F7F8FA`. Tokens declares dans `src/index.css` via `@theme`.
- Typographie : Space Grotesk pour les titres et prix, Inter pour le texte.
- Mobile-first : carte et saisie empilees sur mobile, deux colonnes sur bureau
  a partir de `lg`.
- Cibles tactiles d'au moins 44 px, libelles visibles, focus visible, contraste
  WCAG 2.1 AA. Audit axe obligatoire apres toute modification d'ecran.
- L'autocompletion appelle l'Edge Function `geocode` avec le JWT de la session
  anonyme, jamais Nominatim directement.
- Les montants restent en millimes entiers dans l'API et les types ; seul
  `utils/format.ts` produit `6,850 DT`. La fourchette est arrondie a 0,1 DT.
- Aucune donnee fictive : pas d'historique simule, pas de surcharge inventee, pas
  de tarif code en dur. L'ecran Tarifs affiche la table `tariffs` telle quelle et
  l'historique ne contient que les estimations reellement creees.
- Le dernier resultat vit dans `sessionStorage` (`taxiprix:last-estimate`). Le
  prix reellement paye est enregistre dans `trips` avec au plus un trajet par
  estimation.
- Leaflet est confine dans un contexte d'empilement (`relative z-0`) pour que les
  surcouches de l'interface restent au-dessus des panes de la carte.
- `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` sont les seules variables
  frontend. La cle `service_role` est interdite : le client la refuse si son JWT
  porte ce role.
- Une session anonyme Supabase est ouverte ou restauree au demarrage ; un echec
  affiche une erreur francaise avec un bouton de reessai. La session est stockee
  dans le navigateur (`taxiprix:supabase-session`).

## Services externes

### Nominatim

- URL : `https://nominatim.openstreetmap.org/search`.
- Parametres : `countrycodes=tn`, `limit=5`, `format=jsonv2`.
- User-Agent obligatoire depuis `NOMINATIM_USER_AGENT`.
- Rate limiter interne : une requete non cachee maximum par seconde.
- Cache memoire `cachetools.TTLCache`, duree `CACHE_TTL_SECONDS`.
- Endpoint expose : `GET /geocode/search?q=...`.
- Reponse : `[{label, lat, lon}]`.

### OpenRouteService

- URL : `https://api.openrouteservice.org/v2/directions/driving-car/geojson`.
- Cle : `ORS_API_KEY`, envoyee dans `Authorization`, jamais loguee.
- Retour : distance, duree et geometrie GeoJSON `LineString`.
- Endpoint expose : `POST /estimate`.
- Timeout : 10 secondes.
- Sans cle, l'application demarre encore et `/estimate` renvoie 503.

## API actuelle

- `GET /health`
- `GET /tariffs`
- `GET /geocode/search?q=...`
- `POST /estimate`

Body `/estimate` :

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

`departure_time`, `force_night_surcharge` et `force_airport_surcharge` sont
optionnels. `luggage_count` vaut 0 par defaut. Sans fuseau, l'heure est
interpretee en heure locale tunisienne. Les coordonnees sont validees dans les
bornes de la Tunisie. La reponse contient `price_min`, `price_max`, `breakdown`,
`distance_km`, `duration_min`, `warnings` et `route_geometry`. Les montants sont
en millimes.

## Trafic

`tariffs.json` contient :

```json
"traffic_multipliers": [
  {"start": "07:00", "end": "09:00", "multiplier": 1.4},
  {"start": "16:30", "end": "19:00", "multiplier": 1.4}
]
```

- Les plages sont locales, la fin est exclusive et le modele refuse les
  chevauchements et les multiplicateurs inferieurs a 1.
- La duree ORS est multipliee avant l'appel a `estimate_fare`.
- ORS ne fournit pas de trafic temps reel : chaque reponse `/estimate` inclut un
  avertissement.
- Le prix actuel etant base sur la distance, le multiplicateur modifie la duree
  affichee mais pas directement le prix.
- Le fuseau tunisien est fixe a UTC+1, sans heure d'ete (regle en vigueur depuis
  2009), pour eviter une dependance systeme a `tzdata`.

## Suppléments

`tariffs.json` contient un bloc `surcharges` avec trois entrees :

```json
"night": {"enabled": false, "verified": false,
          "value": {"percentage": null, "start": null, "end": null}},
"airport": {"enabled": false, "verified": false,
            "value": {"amount_millimes": null, "zones": []}},
"luggage": {"enabled": false, "verified": false,
            "value": {"amount_per_bag_millimes": null}}
```

Regles :

- Un supplément n'est applique que si `enabled` est vrai et que son montant ou
  pourcentage est renseigne. `verified` ne conditionne pas l'application, mais
  `false` ajoute un avertissement « Supplément non vérifié ».
- Les trois suppléments sont actuellement desactives, non verifies et sans
  montant : aucun ne doit etre applique en l'etat.
- Nuit : majoration en pourcentage du sous-total base + distance + attente,
  detectee avec l'heure locale de depart. La plage peut traverser minuit
  (22:00-05:00), la fin est exclusive.
- Aeroport : montant fixe applique une seule fois si le depart ou la destination
  est dans le rayon d'une zone (Tunis-Carthage, Monastir, Djerba-Zarzis,
  Sfax-Thyna, Enfidha-Hammamet). Coordonnees et rayons sont modifiables.
- Bagages : montant fixe multiplie par `luggage_count`.
- Le body `/estimate` accepte `force_night_surcharge`,
  `force_airport_surcharge` et `luggage_count`. Un forcage ne peut jamais
  appliquer un montant absent : la reponse ajoute alors un avertissement
  « non configuré ».
- Chaque supplément applique figure dans `breakdown.surcharges` avec un libelle
  francais et son montant en millimes.
- Le frontend expose trois cases a cocher (Nuit, Aeroport, Bagages) et un
  compteur de bagages ; les avertissements sont affiches dans le resultat.

## Gestion des erreurs

`ServiceError` et ses sous-classes portent un statut HTTP et un code stable. Le
handler FastAPI renvoie `{"detail": "message francais", "code": "..."}`.

- Timeout : 504.
- Quota (403/429) ou ORS non configure : 503.
- Cle ORS invalide (401) : 503.
- Aucun itineraire : 422.
- Coordonnees hors Tunisie ou requete invalide : 422.
- Reponse externe invalide ou service indisponible : 502.

## Commandes

Depuis `backend/` :

```bash
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
pytest
pytest --cov=app.services.fare --cov-report=term-missing
```

Documentation interactive : `http://127.0.0.1:8000/docs`.

Depuis `frontend/` :

```bash
npm install
cp .env.example .env
npm run dev
npm run build
npm run lint
```

Depuis la racine, pour les modules partages Supabase :

```bash
npx --yes deno test --allow-read supabase/functions/tests
npx --yes deno test --allow-read --coverage=coverage supabase/functions/tests
npx --yes deno coverage coverage --include=".*_shared/fare\.ts"
```

Le rapport `deno coverage` echoue sous Windows avec le lanceur `npx deno`
(`Missing transpiled source code`) meme sur un projet minimal. Sur un runner
Linux, utiliser les commandes ci-dessus ; sinon mesurer la couverture a partir
du JSON V8 et de la source map inline. Mesure du 2026-11-15 : 95,76 % des lignes
executables de `fare.ts` (384/401).

Le frontend attend un projet Supabase lie et les variables
`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` dans `frontend/.env`. Les
migrations, le seed et le deploiement des Edge Functions doivent etre appliques
sur ce projet pour la recette. Le backend FastAPI n'est plus appele par
l'interface.

## Migration Supabase

- Branche de travail : `migration-supabase`.
- Sauvegarde de l'application FastAPI : tag `legacy-fastapi`, commit `1976a5f`.
  Le backend ne sera supprime qu'a la phase 7, apres parite prouvee.
- Audit complet : `docs/MIGRATION_AUDIT.md` (endpoints, logique metier,
  configuration, correspondance avant/apres, anomalies et plan par phases).
- Golden cases : `supabase/functions/_shared/fixtures/golden_cases.json`.
  22 cas autonomes generes depuis l'oracle Python, avec tarifs complets,
  entrees, options et resultat attendu en millimes.
- Les montants 10 %, 500 et 250 millimes des cas supplementaires sont des
  fixtures pytest, pas des tarifs officiels. La configuration de production reste
  desactivee, non verifiee et sans montant.
- Aucune couche SQL n'existait avant la migration : pas de SQLAlchemy, Alembic,
  table ni donnee historique. Le script de donnees devra documenter une archive
  vide, sans inventer de lignes.

## Etat actuel

- Etape 1 terminee : socle backend, tarifs, tests et documentation.
- Etape 2 terminee : geocodage Nominatim, routing ORS, trafic horaire, nouveaux
  modeles, erreurs francaises et tests mockes.
- Etape 3 terminee : frontend responsive construit d'apres les maquettes Stitch,
  quatre ecrans, carte Leaflet/OSM, autocompletion, resultat persiste en session,
  accessibilite et documentation.
- Etape 4 terminee : configuration des supplements nuit/aeroport/bagages,
  detection automatique, forcage via `/estimate`, lignes de detail dans
  `breakdown.surcharges`, avertissements et cases a cocher frontend.
- Verification du 2026-11-15 :
  - 97 tests pytest passent sans appel reseau ;
  - couverture de `app/services/fare.py` : 100 %, aucune ligne manquante ;
  - `npm run build` passe (TypeScript strict + build Vite) ;
  - `npm run lint` retourne 0 avertissement et 0 erreur ;
  - axe ne signale aucune violation WCAG 2.1 AA sur l'estimation et le resultat,
    en 390 × 844 et 1440 × 1000 ;
  - geocodage reel verifie (5 suggestions pour une adresse a Tunis) et erreur 503
    reelle affichee en francais sans `ORS_API_KEY` ;
  - parcours de resultat valide avec une reponse `/estimate` simulee : les trois
    supplements apparaissent dans le detail et les avertissements
    « Supplement non verifie » sont visibles ;
  - le body envoye par le frontend contient bien `force_night_surcharge`,
    `force_airport_surcharge` et `luggage_count: 2`.
- Le format reel de Nominatim a ete verifie manuellement et le parsing du
  service geocoding fonctionne. Les libelles peuvent rester multilingues selon
  les donnees OpenStreetMap.
- Point de reference mocke : trajet de 9 km, duree 20 min, pointe a 1,4, prix
  de 6 254 a 7 505 millimes.
- La recette reelle Tunis Centre vers aeroport Tunis-Carthage n'a pas encore ete
  executee : `ORS_API_KEY` n'est pas present dans l'environnement local.
- L'historique est fonctionnel : estimations paginees, recherche par adresse,
  statistiques et suppression. Le bouton « Enregistrer le trajet » enregistre le
  prix reel avec au plus un trajet par estimation.
- Les frais d'attente et les trois supplements restent a zero tant que leurs
  montants officiels ne sont pas verifies et renseignes. Les zones aeroport et
  leurs rayons sont deja modifiables.
- Migration Supabase, phase 0 terminee le 2026-11-15 : baseline versionnee,
  tag `legacy-fastapi`, branche `migration-supabase`, audit produit et
  22 golden cases generes depuis Python. Les 97 tests pytest passent toujours ;
  FastAPI reste inchange et aucune fonctionnalite Supabase n'est encore active.
- Phase 1 implementee : 4 tables (`tariffs`, `estimates`, `trips`,
  `api_rate_limits`), index, contraintes, RLS, seed du tarif actif,
  `consume_rate_limit()`, `get_user_history_stats()` et test pgTAP de 18
  assertions. `supabase db reset` et `supabase test db` n'ont pas ete executes
  localement : ils doivent tourner sur un projet Supabase lie (ou une machine
  avec Docker) avant la mise en production.
- Phase 2 terminee : `_shared/fare.ts` reproduit le calcul Python (tarif de
  base, distance, plage, trafic, attente nulle, nuit, aeroport, bagages,
  avertissements) avec BigInt et arrondis demi-superieur / demi-pair. 75 tests
  Deno passent, dont les 22 golden cases, sans appel reseau. Couverture mesuree
  de `fare.ts` : 95,76 % des lignes executables.
- Verification du 2026-11-15 pour la phase 2 :
  `npx --yes deno test --allow-read supabase/functions/tests` retourne
  `75 passed | 0 failed` ; les montants et avertissements des golden cases sont
  identiques a l'oracle Python ; les cas limites 0 distance, duree negative,
  bagages invalides, notation scientifique, rayon aeroport et forcages sont
  couverts.
- Phase 3 terminee (verification distante en attente) : fonctions `geocode` et
  `estimate`, clients ORS, cache TTL, limite de debit PostgreSQL, authentification
  JWT anonyme, CORS strict, erreurs francaises et insertion service_role. 102
  tests Deno passent avec `fetch` mocke (succes, 401, 403, 405, 429, 500, 502,
  503, 504, payload invalide, timeout, quota). Les deux entrypoints passent
  `deno check --node-modules-dir=auto`.
- La recette reelle `supabase functions serve` puis Tunis Centre vers
  aeroport Tunis-Carthage n'a pas encore ete executee localement : elle exige un
  projet Supabase lie et `ORS_API_KEY`. Elle reste a faire sur le projet
  Supabase avant l'acceptation finale.
- Phase 4 terminee (recette distante en attente) : le frontend utilise
  `@supabase/supabase-js`, ouvre une session anonyme persistante, appelle les
  Edge Functions `geocode` et `estimate` avec le JWT, lit `tariffs` et
  `estimates` sous RLS, enregistre le prix reel dans `trips` et affiche un
  historique pagine avec recherche, statistiques et suppression. `VITE_API_URL`
  et tous les appels FastAPI ont ete retires. Migration
  `20261115172000_unique_trip_per_estimate.sql` : un seul trajet par estimation.
  `vercel.json` ajoute la reecriture SPA.
- Verification de la phase 4 (2026-11-15) : `npm run lint` retourne 0
  avertissement et 0 erreur ; `npm run build` passe (TypeScript strict + Vite).
  La recette fonctionnelle complete (estimation -> resultat -> prix reel ->
  historique) exige le projet Supabase de l'utilisateur, car aucun Supabase local
  n'est lance dans cet environnement.
- Phase 5 terminee (verification distante en attente) : audit applique et
  documente dans `docs/MIGRATION_AUDIT.md`. Geometrie ORS bornee a 20 000 points
  et contrainte SQL, tarifs inactifs invisibles sous RLS, purge quotidienne des
  compteurs de debit, validation stricte de `VITE_SUPABASE_URL` (HTTPS, origine
  seule), refus de `service_role`, prix reel persiste dans la session, erreurs
  Edge 401/429/5xx traduites, MapView chargee a la demande (bundle initial
  569 kB, 162 kB gzip) et associations ARIA du prix reel. Le test pgTAP passe a
  18 assertions (tarifs inactifs, unicite du trajet).
- Verification de la phase 5 (2026-11-15) : `npm run lint` retourne 0
  avertissement et 0 erreur ; `npm run build` reussit ; 102 tests Deno passent ;
  `supabase test db` et l'audit axe restent a executer sur le projet lie ou avec
  Docker, absents de cet environnement.
- Phase 6 terminee : `README.md` reecrit pour Supabase avec diagramme Mermaid,
  `docs/SETUP.md` couvre la creation du projet, Auth anonyme, migrations, seed,
  secrets, deploiement sans Docker, verification 401/API et recette,
  `docs/DEPLOY.md` couvre Supabase + Vercel, CORS, rollback et checklist.
  `.github/workflows/ci.yml` execute lint, build, `deno check` et les tests sans
  Docker ni secret. Le commentaire pgTAP documente `supabase test db --remote`.
- Verification de la phase 6 (2026-11-15) : `npm run lint` retourne 0
  avertissement et 0 erreur ; `npm run build` reussit ; `deno check` passe sur
  les deux entrypoints et les tests ; 102 tests Deno passent. La CI n'a pas
  encore tourne sur GitHub et `supabase test db --remote` attend le projet lie.

## Consigne de maintenance

Mettre ce fichier a jour a chaque etape du projet, notamment l'etat actuel, les
decisions d'architecture et les commandes.
