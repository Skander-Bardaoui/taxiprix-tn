# TaxiPrix TN — Frontend

Interface React de TaxiPrix TN : estimation du prix d'une course en taxi
individuel en Tunisie. L'interface est entièrement en français ; le code, les
types et les commentaires sont en anglais.

## Stack

- React 19 + TypeScript strict
- Vite
- Tailwind CSS v4 (`@tailwindcss/vite`)
- React Router
- react-leaflet + Leaflet, tuiles OpenStreetMap
- Lucide React (icônes)
- Oxlint

## Prérequis

- Node.js 22+ (développé avec Node 26)
- Le backend TaxiPrix TN lancé sur `http://127.0.0.1:8000`

## Installation

Depuis `frontend/` :

```bash
npm install
cp .env.example .env
npm run dev
```

L'application est servie par défaut sur <http://127.0.0.1:5173>.

## Configuration

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `VITE_API_URL` | URL de base de l'API FastAPI | `http://127.0.0.1:8000` |

`VITE_API_URL` est lue au démarrage par Vite. Toute modification nécessite un
redémarrage du serveur de développement. Les variables `VITE_*` sont publiques :
ne jamais y placer de secret.

## Scripts

```bash
npm run dev      # serveur de développement
npm run build    # vérification TypeScript puis build de production
npm run lint     # Oxlint
npm run preview  # prévisualisation du build
```

## Écrans

| Route | Écran | Contenu |
| --- | --- | --- |
| `/` | Estimer | Carte OpenStreetMap, formulaire départ/destination, autocomplétion, position actuelle, inversion, lancement de l'estimation |
| `/resultat` | Résultat | Itinéraire tracé, fourchette de prix, distance, durée, détail repliable, avertissements, nouvelle estimation |
| `/historique` | Historique | Structure, filtres désactivés et état vide (logique prévue à l'étape 6) |
| `/tarifs` | Tarifs | Tarifs et multiplicateurs lus depuis `GET /tariffs` |

Toute autre URL redirige vers `/`.

## Comportement

- L'autocomplétion interroge `GET /geocode/search?q=...` du backend avec un
  debounce de 400 ms et annule les requêtes obsolètes (`AbortController`).
- Le bouton de position utilise la Geolocation API, vérifie que le point est en
  Tunisie puis recherche une adresse lisible.
- Une estimation exige deux lieux sélectionnés dans les suggestions et distincts.
- Les cases « Nuit », « Aéroport » et « Bagages » forcent les suppléments
  correspondants (`force_night_surcharge`, `force_airport_surcharge`,
  `luggage_count`). Sans case cochée, la nuit et l'aéroport restent détectés
  automatiquement par le backend.
- Le résultat est conservé dans `sessionStorage` sous la clé
  `taxiprix:last-estimate`. Un rechargement de `/resultat` fonctionne dans le même
  onglet ; un accès direct sans estimation affiche un état vide.
- Les montants restent en millimes dans l'API et sont formatés à l'affichage :

```ts
formatMillimes(6254)        // "6,254 DT"
formatPriceRange(6254, 7505) // "6,3 – 7,5 DT"
```

- Le prix exact utilise 3 décimales avec virgule ; la fourchette est arrondie à
  0,1 DT comme prévu par la maquette.
- Les tarifs ne sont jamais codés en dur : l'écran Tarifs affiche les valeurs
  réelles de l'API, y compris les champs non configurés.

## Structure

```text
frontend/
  src/
    components/          # AppShell, header/nav/footer, carte, autocomplétion, états
    hooks/               # useDebounce, useGeocodeSearch, useTariffs
    pages/               # EstimatePage, ResultPage, HistoryPage, TariffsPage
    services/api.ts      # client typé de l'API et erreurs françaises
    types/api.ts         # contrat TypeScript aligné sur le backend
    utils/format.ts      # formatage TND, distances, durées, horaires
    utils/estimateSession.ts
    App.tsx              # routes
    index.css            # tokens Tailwind et styles Leaflet
    main.tsx
  .env.example
  index.html
  vite.config.ts
```

## Accessibilité

- Libellés visibles et combobox ARIA avec navigation clavier
  (flèches, Entrée, Échap).
- Cibles tactiles d'au moins 44 px.
- Lien d'évitement, titres sémantiques, focus visible, erreurs en `role="alert"`.
- Contrastes vérifiés avec axe (WCAG 2.1 AA) sur les quatre écrans, en mobile
  (390 × 844) et en bureau (1440 × 1000).

## Limites connues

- Sans `ORS_API_KEY` côté backend, `/estimate` renvoie une erreur 503 affichée en
  français ; le parcours de résultat ne peut pas être validé en conditions
  réelles.
- « Enregistrer le trajet » est désactivé jusqu'à l'étape historique.
- L'écran Tarifs reflète l'API : l'attente et les trois suppléments ne sont pas
  configurés, et aucune surcharge n'est inventée.
- Cocher un supplément dont le montant est encore `null` ne modifie pas le prix ;
  le résultat affiche un avertissement « non configuré ».
- Le tracé et les prix dépendent des données OpenStreetMap et OpenRouteService.
