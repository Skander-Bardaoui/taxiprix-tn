# TaxiPrix TN — Frontend

Interface React de TaxiPrix TN : estimation du prix d'une course en taxi
individuel en Tunisie. L'interface est entièrement en français ; le code, les
types et les commentaires sont en anglais.

## Stack

- React 19 + TypeScript strict
- Vite
- Tailwind CSS v4 (`@tailwindcss/vite`)
- React Router
- `@supabase/supabase-js` (Auth anonyme, PostgREST, Edge Functions)
- react-leaflet + Leaflet, tuiles OpenStreetMap
- Lucide React (icônes)
- Oxlint

## Prérequis

- Node.js 22+ (développé avec Node 26)
- Un projet Supabase configuré : migrations appliquées, seed chargé, connexion
  anonyme activée, fonctions `geocode` et `estimate` déployées, secrets
  `ORS_API_KEY` et `ALLOWED_ORIGINS` définis.

## Installation

Depuis `frontend/` :

```bash
npm install
cp .env.example .env
npm run dev
```

L'application est servie par défaut sur <http://127.0.0.1:5173>.

## Configuration

| Variable | Rôle |
| --- | --- |
| `VITE_SUPABASE_URL` | URL du projet Supabase |
| `VITE_SUPABASE_ANON_KEY` | Clé publique anon du projet |

Les variables `VITE_*` sont publiques : ne jamais y placer la clé
`service_role`. Le client refuse d'ailleurs une clé JWT dont le rôle est
`service_role`.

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
| `/` | Estimer | Carte OpenStreetMap, formulaire départ/destination, autocomplétion, position actuelle, choix sur la carte, inversion, lancement de l'estimation |
| `/resultat` | Résultat | Itinéraire tracé, fourchette de prix, distance, durée, détail repliable, avertissements, enregistrement du prix réel |
| `/historique` | Historique | Estimations paginées, recherche par adresse, statistiques et suppression |
| `/tarifs` | Tarifs | Tarif actif et multiplicateurs lus dans la table `tariffs` via RLS |

Toute autre URL redirige vers `/`.

## Comportement

- Au démarrage, le frontend ouvre ou restaure une session anonyme Supabase
  (`useSession`). La session est persistée dans le stockage local du navigateur ;
  un échec de connexion affiche une erreur française avec un bouton de réessai.
- L'autocomplétion appelle l'Edge Function `geocode` avec le JWT de la session,
  un debounce de 400 ms et l'annulation des requêtes obsolètes
  (`AbortController`).
- La barre d'outils sous les champs propose « Carte départ », « Carte arrivée »,
  « Ma position » et « Inverser ». Un mode de sélection sur la carte se
  matérialise par un champ surligné et un bouton « Annuler » ; un clic sur la
  carte place le départ ou la destination. Les deux repères peuvent aussi être
  déplacés. L'adresse est résolue par `geocode?lat=&lon=` ; si elle est
  introuvable, un libellé de coordonnées reste utilisable.
- Une estimation appelle l'Edge Function `estimate` et enregistre le résultat
  dans `sessionStorage` sous la clé `taxiprix:last-estimate`.
- Les tarifs, l'historique et les statistiques passent par PostgREST sous RLS ;
  chaque navigateur ne voit que ses propres estimations et trajets.
- Depuis le résultat, « Enregistrer le trajet » saisit le prix réellement payé
  avec trois décimales maximum et l'insère dans `trips`.
- L'historique se réouvre dans l'écran de résultat et permet de supprimer une
  estimation (le trajet associé est supprimé par cascade).
- Les montants restent en millimes dans l'API et les types ; seul
  `utils/format.ts` produit `6,850 DT`. La fourchette est arrondie à 0,1 DT.
- Aucune donnée fictive : l'écran Tarifs affiche la base telle quelle et
  l'historique ne contient que des estimations réellement créées.

## Structure

```text
frontend/
  src/
    components/          # AppShell, header/nav/footer, carte, autocomplétion, états
    hooks/               # useDebounce, useGeocodeSearch, useTariffs, useSession
    pages/               # EstimatePage, ResultPage, HistoryPage, TariffsPage
    services/api.ts      # Edge Functions, requêtes PostgREST, erreurs françaises
    services/supabase.ts # client Supabase, session anonyme, configuration
    services/errors.ts   # ApiError et messages d'erreur
    types/api.ts         # contrats TypeScript
    utils/format.ts      # formatage TND, distances, durées, horaires
    utils/estimateSession.ts
    App.tsx              # routes
    index.css            # tokens Tailwind et styles Leaflet
    main.tsx
  .env.example
  index.html
  vercel.json            # réécriture SPA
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

- Sans le secret `ORS_API_KEY` côté Supabase, `estimate` renvoie une erreur 503
  affichée en français.
- Les suppléments sont ceux de la décision ministérielle du 14 décembre 2022 :
  nuit +50 % de 21 h à 5 h, +4,500 DT au départ d'une station d'aéroport,
  1,000 DT par bagage de plus de 10 kg. La nuit et l'aéroport sont détectés
  automatiquement ; les cases servent à les forcer.
- Cocher un supplément dont le montant serait remis à `null` ne modifie pas le
  prix ; le résultat affiche alors un avertissement « non configuré ».
- Le tracé et les prix dépendent des données OpenStreetMap et OpenRouteService.
- Une estimation ne peut recevoir qu'un seul prix réel.
