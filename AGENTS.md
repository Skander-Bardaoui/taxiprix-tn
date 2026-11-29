# Contexte du projet TaxiPrix TN

## Produit

TaxiPrix TN estime le prix d'une course en taxi individuel en Tunisie a partir
d'un point de depart et d'une destination. Les Edge Functions recherchent les
adresses, calculent l'itineraire routier, appliquent les multiplicateurs horaires
puis estiment une fourchette de prix en dinars tunisiens (TND). Le resultat peut
etre conserve avec le prix reellement paye.

## Monorepo

- `frontend/` : interface React 19 + Vite + TypeScript strict + Tailwind CSS v4.
- `supabase/` : PostgreSQL, migrations, seed, Edge Functions et tests pgTAP.
- `docs/` : installation et deploiement.
- `scripts/` : rapport d'archive des donnees, sans ecriture Supabase.
- `stitch_taxiprix_tn_estimator/` : maquettes HTML et captures de reference
  (variantes mobile et bureau pour les quatre ecrans).

## Regles produit et techniques

- Toute l'interface utilisateur est en francais.
- Le code, les noms de variables, les noms de fonctions et les commentaires sont
  en anglais.
- Devise : dinar tunisien (TND).
- Les montants sont stockes en millimes entiers dans le code, l'API et la base
  (1 TND = 1 000 millimes) pour eviter les erreurs de flottants.
- Les montants sont formates cote affichage sous la forme `6,850 DT`.
- Les tarifs ne sont jamais codes en dur dans la logique metier : ils vivent dans
  la table `tariffs`, alimentee par `supabase/seed.sql`.
- Le calcul tarifaire est une fonction pure, sans acces HTTP, fichier ni base.
- Les handlers restent minces : validation stricte, dependances injectees, appel
  des services.
- Le typage TypeScript est explicite et strict, sans `any`.
- Les cles API ne doivent jamais etre journalisees ni exposees dans une reponse.
  La cle ORS vit uniquement dans les secrets Supabase et part dans l'en-tete
  `Authorization` vers OpenRouteService.
- Les champs d'attente peuvent etre `null` ; dans ce cas l'attente est ignoree et
  un avertissement est renvoye dans la reponse.
- Aucune valeur metier n'est inventee : un supplement non verifie reste
  `enabled = false`, `verified = false` et sans montant.
- Aucune donnee fictive : pas d'historique simule, pas de surcharge inventee, pas
  de tarif code en dur.
- Les tests ne doivent jamais effectuer d'appel reseau reel : ORS et Supabase
  sont mockes.

## Architecture Supabase

```text
supabase/
  config.toml                    # verify_jwt, Auth anonyme, seed
  migrations/
    20261115170000_initial_schema.sql
    20261115171000_server_functions.sql
    20261115172000_unique_trip_per_estimate.sql
    20261115173000_audit_hardening.sql
  seed.sql                       # tarif actif officiel, supplements verifies
  functions/
    _shared/
      types.ts                   # contrats TypeScript
      errors.ts                  # AppError, codes et statuts stables
      cors.ts                    # ALLOWED_ORIGINS sans « * »
      datetime.ts                # Tunisie UTC+1, plages traversant minuit
      validation.ts              # body /estimate, tarifs, geocodage
      fare.ts                    # estimateFare() pur avec BigInt
      ors.ts                     # geocodage, geocodage inverse et routage
      geocode_cache.ts           # cache memoire TTL
      http.ts                    # JSON, taille, methodes, en-tetes
      records.ts
      supabase.ts                # Auth, tarifs, insertion, rate limit
      fixtures/golden_cases.json # 22 cas de reference
    geocode/handler.ts + index.ts
    estimate/handler.ts + index.ts
    tests/                       # 109 tests Deno sans reseau
  tests/rls_isolation.sql        # 18 assertions pgTAP
```

### Tables

| Table | Contenu | Acces client |
| --- | --- | --- |
| `tariffs` | Versions du barème, une seule active | Lecture des lignes actives |
| `estimates` | Estimations creees par `estimate` | Lecture et suppression de ses lignes |
| `trips` | Prix reellement paye, un par estimation | Lecture, insertion et suppression de ses lignes |
| `api_rate_limits` | Compteurs des Edge Functions | Aucun acces |

RLS est actif sur les quatre tables. L'insertion d'une estimation est reservee
au client `service_role`. Un trajet est lie a sa propre estimation par une cle
etrangere composite et un index unique par estimation. Les tarifs inactifs sont
invisibles des clients.

## Edge Functions

- `GET /functions/v1/geocode?q=...` : JWT obligatoire, 120 requetes par minute
  et par utilisateur, cache memoire TTL 3600 s
  (`GEOCODE_CACHE_TTL_SECONDS`), puis ORS Geocoding avec
  `boundary.country=TN`, `size=5`. Seuls les resultats tunisiens sont renvoyes.
- `GET /functions/v1/geocode?lat=...&lon=...` : meme authentification, meme
  limite et meme cache, puis ORS Reverse Geocoding avec
  `boundary.country=TN`, `size=1`. Cet appel fournit le libelle lisible d'un
  point choisi ou deplace sur la carte.
- `POST /functions/v1/estimate` : JWT obligatoire, 20 requetes par minute et par
  utilisateur, tarif actif lu dans PostgreSQL, ORS `driving-car` avec timeout de
  10 s, calcul `estimateFare`, insertion de l'estimation avec le role de
  service, reponse `{estimate_id, price_min, price_max, breakdown, distance_km,
  duration_min, warnings, route_geometry}`.
- Le body accepte `origin`, `destination`, `departure_time`, `force_night`,
  `force_airport`, `luggage_count`, `origin_label` et `dest_label`.
- Le controle de debit passe par `consume_rate_limit()` en service_role. Aucun
  client ne peut lire `api_rate_limits` ni executer la fonction.
- Secrets attendus : `ORS_API_KEY`, `ALLOWED_ORIGINS` (jamais `*`),
  `GEOCODE_CACHE_TTL_SECONDS` (optionnel). `SUPABASE_URL`, `SUPABASE_ANON_KEY` et
  `SUPABASE_SERVICE_ROLE_KEY` sont injectes par Supabase. Aucune cle ni aucun
  corps de requete n'est journalise.
- `verify_jwt = true` pour les deux fonctions dans `supabase/config.toml`.
- Reponses d'erreur : `{detail: "message francais", code: "..."}` avec 400/401/
  403/405/413/422/429/500/502/503/504 selon la cause.
- CORS accepte uniquement les origines exactes de `ALLOWED_ORIGINS`, avec les
  methodes `GET`, `POST` et `OPTIONS`. Une origine inconnue est refusee en 403.
- La geometrie ORS est bornee a 20 000 points, cote fonction et cote SQL.

## Calcul tarifaire

- Tarif actif du 15 decembre 2022 : base `900` millimes, `47` millimes par pas
  de `79` metres, fourchette `1.0` a `1.2`.
- Plages de pointe `07:00-09:00` et `16:30-19:00` avec un multiplicateur de
  duree de `1.4`. Le debut est inclusif, la fin est exclusive.
- L'heure sans fuseau est lue en heure tunisienne UTC+1, sans heure d'ete. Les
  plages de nuit peuvent traverser minuit.
- Les calculs decimaux utilisent des `BigInt` pour reproduire exactement
  l'arrondi demi-superieur des montants et l'arrondi demi-pair des durees.
- Tout ajout de regle metier doit d'abord passer les 22 golden cases, puis
  AJOUTER un test de limite.
- L'attente reste a zero tant que son tarif officiel n'est pas renseigne.
- Les trois supplements sont actifs et verifies dans `seed.sql`, d'apres la
  decision ministerielle du 14 decembre 2022 :
  - nuit : `50` % du montant du compteur, de `21:00` a `05:00`, debut inclusif
    et fin exclusive ;
  - aeroport : `4500` millimes ajoutes au compteur, uniquement pour une course
    qui part d'une station d'aeroport (detection sur le depart seul) ;
  - bagages : `1000` millimes par bagage volumineux (plus de 45 cm dans une
    dimension et plus de 10 kg).
- Un forcage ne peut jamais appliquer un montant absent : sans montant officiel,
  le supplement reste sans effet et produit seulement un avertissement.
- Le prix depend de la distance ; le multiplicateur de pointe modifie la duree
  affichee, pas directement le prix.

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
      MapView.tsx          # Leaflet, tuiles OSM, clic et reperes deplacables
      PlaceAutocomplete.tsx# combobox ARIA et debounce 400 ms
      ErrorAlert.tsx       # erreur francaise avec reessai optionnel
      Spinner.tsx
      Skeleton.tsx
    hooks/
      useDebounce.ts
      useGeocodeSearch.ts  # recherche annulable et etat derive
      useSession.ts        # session anonyme Supabase, persistance, expiration
      useTariffs.ts
    pages/
      EstimatePage.tsx     # carte, formulaire, barre carte/GPS, supplements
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

## Regles frontend

- Interface 100 % francaise, y compris les erreurs et les etats vides.
- TypeScript strict, aucun `any`, composants reutilisables et types.
- Couleurs de la maquette : jaune taxi `#FFC107`, bleu nuit `#1A2238`, canvas
  `#F7F8FA`. Tokens declares dans `src/index.css` via `@theme`.
- Typographie : Space Grotesk pour les titres et prix, Inter pour le texte.
- Mobile-first : carte et saisie empilees sur mobile, deux colonnes sur bureau
  a partir de `lg`.
- Cibles tactiles d'au moins 44 px, libelles visibles, focus visible, contraste
  WCAG 2.1 AA. Audit axe obligatoire apres toute modification d'ecran.
- L'autocompletion appelle l'Edge Function `geocode` avec le JWT de la session
  anonyme.
- Le depart et la destination peuvent etre choisis par clic sur la carte ou par
  deplacement de leur repere. Le libelle est resolu par le geocodage inverse
  `geocode?lat=&lon=`; si l'adresse est introuvable, les coordonnees restent
  utilisables avec un libelle de repli.
- Le mode de selection sur la carte est explicite par champ, annulable, et ne
  remplace jamais une adresse sans action de l'utilisateur. Les actions carte,
  GPS et inversion vivent dans une barre sous les champs, avec des libelles
  visibles et des etats actifs ou de chargement explicites.
- Les montants restent en millimes entiers dans l'API et les types ; seul
  `utils/format.ts` produit `6,850 DT`. La fourchette est arrondie a 0,1 DT.
- Le dernier resultat vit dans `sessionStorage` (`taxiprix:last-estimate`). Le
  prix reellement paye est enregistre dans `trips` avec au plus un trajet par
  estimation.
- La session anonyme est persistee sous `taxiprix:supabase-session`.
- `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` sont les seules variables
  frontend. Aucun secret ne doit y figurer ; une cle `service_role` est refusee.
- L'adresse Supabase doit etre une origine sans chemin, en HTTPS hors hote local.
- Leaflet est confine dans un contexte d'empilement (`relative z-0`) pour que les
  surcouches de l'interface restent au-dessus des panes de la carte.
- Leaflet et `react-leaflet` sont charges a la demande.
- Aucune donnee fictive : l'ecran Tarifs affiche la table `tariffs` telle quelle
  et l'historique ne contient que les estimations reellement creees.
- Un supplement demande sans montant officiel s'affiche comme « demande mais non
  configure » et n'ajoute aucun montant ; il ne doit jamais etre presente comme
  applique.

## Services externes

### OpenRouteService

- Geocodage :
  `https://api.heigit.org/pelias/v1/search` avec
  `boundary.country=TN`, `size=5` et `lang=fr`.
- Geocodage inverse : `https://api.heigit.org/pelias/v1/reverse`.
- Itineraire :
  `https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson`.
- L'ancien hote `api.openrouteservice.org` a ete arrete par HeiGIT
  (annonce du 2026-04-28) et repond `410 Gone`. La cle ORS existante reste
  valable sur `api.heigit.org` sans changement d'en-tete.
- Cle : `ORS_API_KEY`, envoyee dans `Authorization`, jamais loguee.
- Retour : distance, duree et geometrie GeoJSON `LineString`.
- Timeout : 10 secondes.
- Sans cle, les fonctions demarrent encore mais renvoient une erreur 503
  explicite.
- ORS ne fournit pas le trafic en temps reel : chaque estimation inclut un
  avertissement.

### OpenStreetMap

- Tuiles de fond et attributions dans Leaflet.
- Aucun appel direct du navigateur a un service de geocodage.

## Tests et CI

```bash
# Depuis la racine
npx --yes deno check --node-modules-dir=auto \
  supabase/functions/estimate/index.ts \
  supabase/functions/geocode/index.ts \
  scripts/migrate_data.ts
npx --yes deno test --allow-read supabase/functions/tests

# Depuis frontend/
npm ci
npm run lint
npm run build

# Sur le projet Supabase heberge
npx supabase db query --remote --yes --file supabase/tests/rls_isolation.sql
```

- 109 tests Deno couvrent le calcul, les golden cases, la validation, les
  erreurs, le cache, CORS, ORS mocke, le geocodage inverse et les handlers.
- 18 assertions pgTAP couvrent l'isolation, les permissions et l'unicite du
  trajet. Sur Supabase heberge, `supabase test db --remote` ne convient pas : le
  role CLI cree pour les tests n'a pas les droits d'ecriture sur `auth.users` et
  `public`.
- `.github/workflows/ci.yml` execute lint, build, `deno check` et les tests sans
  Docker ni secret.
- La CI ne teste pas la base distante, le navigateur ni l'accessibilite.

## Commandes

Depuis `frontend/` :

```bash
npm ci
cp .env.example .env
npm run dev
npm run lint
npm run build
npm run preview
```

Depuis la racine, avec un projet Supabase lie :

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push --remote --include-seed
npx supabase secrets set ORS_API_KEY=<cle> ALLOWED_ORIGINS=<origine>
npx supabase functions deploy geocode estimate --remote --use-api
npx supabase functions list --remote
npx supabase db query --remote --yes --file supabase/tests/rls_isolation.sql
```

Documentation : `docs/SETUP.md` pour l'installation, `docs/DEPLOY.md` pour la
production. Les deux procedures n'exigent ni Docker ni Supabase local.

## Etat actuel

- Migration Supabase terminee : schema, RLS, seed, fonctions serveur, Edge
  Functions, frontend, historique, prix reel, documentation et CI.
- Le frontend n'utilise que Supabase : Auth anonyme, Edge Functions et
  PostgREST sous RLS.
- Le depot ne contient plus que les composants actifs : `frontend/`,
  `supabase/`, `docs/`, `scripts/` et les maquettes. Aucune implementation
  serveur concurrente n'est presente.
- Verification locale du 2026-11-29 : migration des URL ORS vers
  `api.heigit.org` (`pelias/v1` pour le geocodage, `openrouteservice/v2` pour
  l'itineraire) ; l'ancien hote renvoyait `410 Gone` en production, ce qui
  affichait le repli « adresse introuvable » sur la carte. Les 109 tests Deno
  passent. Le deploiement des fonctions reste a faire via
  `npx supabase functions deploy geocode estimate --remote --use-api`.
- Verification locale du 2026-11-15 :
  - 109 tests Deno passent sans appel reseau ;
  - `deno check` passe sur les deux entrypoints, les tests et le script
    d'archive ;
  - `npm run lint` retourne 0 avertissement et 0 erreur ;
  - `npm run build` passe (TypeScript strict + Vite) ;
  - le bundle initial est de 574 kB (163 kB gzip), la carte etant dans un chunk
    separe de 158 kB.
  - le parcours carte a ete verifie dans Chromium headless en 1280x900 et
    390x844 : clic pour le depart et la destination, geocodage inverse,
    deplacement du repere et absence d'erreur console.
  - le formulaire d'estimation utilise des champs pleine largeur et une barre
    d'outils Carte/GPS/Inverser ; les etats initial, selection carte et
    localisation GPS passent axe sans violation WCAG 2.1 AA en 1280x900 et
    390x844.
  - le formulaire a ete compacte sur telephone le 2026-11-15 : suppléments sur
    une seule ligne, badge masque sur mobile et marges sures iOS ; la carte est
    reglee a `40dvh` (260 a 380 px) pour rester lisible sans noyer le
    formulaire (338 px en 390x844, 260 px en 360x640) ;
  - le 2026-11-15, la selection d'une suggestion resiste au blur declenche
    avant le clic sur iOS : la liste deroulante reste montee pendant
    l'interaction tactile, la selection ferme la liste et le clavier ;
- Projet Supabase heberge configure le 2026-11-15 :
  - 4 migrations et le seed sont appliques ;
  - la connexion anonyme est active ;
  - `ALLOWED_ORIGINS` accepte les origines Vite locales `5173` et `5174` ;
  - `geocode` et `estimate` sont deployees et actives ;
  - `ORS_API_KEY` est defini cote secrets Supabase ;
  - le geocodage reel renvoie 5 resultats pour Tunis Centre et pour
    l'aeroport Tunis-Carthage ;
  - le geocodage inverse reel renvoie un libelle tunisien pour
    `lat=36.8065&lon=10.1815`, utilise par le choix des points sur la carte ;
  - une estimation reelle Tunis Centre vers aeroport Tunis-Carthage renvoie
    `5878` a `7054` millimes pour `8.367` km et `12.27` min, avec 136 points de
    trace, et la ligne est persistee dans `estimates` ;
  - le seed mis a jour le 2026-11-15 applique les trois supplements verifies ;
    une estimation reelle de nuit (`23:00`) au depart de la zone
    Tunis-Carthage avec deux bagages ajoute `4451` millimes de nuit, `4500`
    d'aeroport et `2000` de bagages ;
  - les fonctions ont ete redeployees le 2026-11-15 : une course vers la zone
    aeroport ne declenche plus le supplement, une course qui en part le
    declenche toujours ;
  - les 18 assertions RLS passent via `db query`, sans Docker ;
  - le test pgTAP qualifie `extensions.plan/is/throws_ok/finish`, utilise des
    CTE de premier niveau pour les `DELETE ... RETURNING` et echoue au premier
    echec via `finish(true)`.
- Etat restant a finaliser :
  - l'audit axe des quatre ecrans reste manuel ;
  - la CI n'a pas encore tourne sur GitHub ;
  - le domaine Vercel doit etre ajoute a `ALLOWED_ORIGINS` apres deploiement ;
  - la recette navigateur doit encore couvrir l'enregistrement du prix reel et
    la suppression depuis l'interface.
- L'historique est fonctionnel : estimations paginees, recherche par adresse,
  statistiques et suppression. Un seul prix reel par estimation.
- Les frais d'attente restent a zero tant que leur tarif officiel n'est pas
  renseigne. Les trois supplements sont appliques avec les valeurs verifiees
  ci-dessus ; les zones aeroport et leurs rayons restent modifiables en base.
- Le texte officiel du 14 decembre 2022 indique `46` millimes par `79` metres,
  alors que le tarif actif audite utilise `47`. Le projet conserve `47` tant que
  la difference n'est pas arbitree : les 22 golden cases reposent dessus.
- Chaque navigateur possede une session anonyme et un historique isoles. Vider
  les donnees du site cree une nouvelle session et perd l'acces a l'ancien
  historique.
- Aucune donnee historique n'a ete importee : l'application precedente ne
  conservait aucune estimation ni trajet.

## Consigne de maintenance

Mettre ce fichier a jour a chaque etape du projet, notamment l'etat actuel, les
decisions d'architecture et les commandes. Toute modification de tarif ou de
supplement doit rester en base, conservee en millimes, et ne jamais inventer une
valeur non verifiee.
