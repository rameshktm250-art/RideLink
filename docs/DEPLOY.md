# Environment, costs and deployment

## 1. What "free for riders" really costs you (the developer)
Riders pay nothing and see no ads. **You** pay Google if usage exceeds the free caps. Google replaced the old $200 monthly credit (March 2025) with a free monthly cap **per SKU**: **10,000** for Essentials SKUs, **5,000** for Pro, **1,000** for Enterprise (accounts billed at India pricing get 70,000 on Essentials; that is by billing country, so Sri Lanka does not qualify automatically). Check the live pricing sheet: <https://developers.google.com/maps/billing-and-pricing/pricing>.

| What the app calls | Per user action | Notes |
|---|---|---|
| Maps JavaScript API — Dynamic Maps | 1 per map load | Essentials |
| Routes API — Compute Routes | 1 per route search (+1 per reroute) | Essentials for basic; traffic-aware requests and some options bill at higher tiers — check the SKU table |
| Places API (New) — Autocomplete + Place Details | 1 session per search | The app sends a session token to keep it to one billable session |
| Places — Nearby/Text Search | 1 per tap on ⛽🔧🏥 | |
| Geocoding | 1 per dropped pin | optional (falls back to coordinates) |

Rough rule: with the free caps, a few thousand rides a month cost nothing; beyond that you pay per 1,000 events. **Set a budget alert and API quotas** in Google Cloud on day one, and restrict the key (below). Firebase Spark plan covers Auth + a small Firestore for free at hobby scale; verify current limits at <https://firebase.google.com/pricing>. If costs become a problem, the cheapest levers are: require sign-in for search, cache nothing from Google (not allowed), or swap to an open routing engine (OSRM/Valhalla) behind `lib/maps/routes.ts`.

## 2. Google Maps Platform setup
1. Create a Cloud project, **enable billing** (required even for free usage).
2. Enable: **Maps JavaScript API**, **Routes API**, **Places API (New)**; optionally **Geocoding API**.
3. Create an API key → **Application restrictions: HTTP referrers** (`https://your-domain/*`, `http://localhost:5173/*`) and **API restrictions** to those APIs. The key is public in the browser; restrictions are your protection.
4. Optional: create a vector Map ID (Map Management) → `VITE_GOOGLE_MAP_ID`. Without it `DEMO_MAP_ID` is used (fine for development).

## 3. Firebase setup (optional)
1. Create a project; add a **Web app**; copy the config into `.env`.
2. Authentication → enable **Email/Password** and **Google**; add your domain to *Authorized domains*.
3. Firestore → create database; publish `firestore.rules` (`firebase deploy --only firestore:rules`).
Without these values the app runs in **on-device mode** (localStorage) and hides cloud sign-in.

## 4. Local run
```bash
cp .env.example .env     # fill in keys (or leave blank for the offline demo)
npm install
npm run dev              # http://localhost:5173  (Web Bluetooth & geolocation work on localhost)
npm test                 # unit tests
npm run build && npm run preview
```
Test on your phone: `npm run dev -- --host`, but Web Bluetooth/geolocation need **HTTPS** off localhost. Use a tunnel (`cloudflared tunnel --url http://localhost:5173`) or deploy to a preview URL.

## 5. Deploy (static site, HTTPS required)
Any static host works; routing uses `#/…` so no rewrite rules are needed.
- **Firebase Hosting:** `npm i -g firebase-tools && firebase login && firebase init hosting` (public dir `dist`, SPA = No) → `npm run build && firebase deploy`.
- **Cloudflare Pages / Netlify / Vercel:** build command `npm run build`, output `dist`, add the `VITE_*` variables in the dashboard.
After deploying, add the live origin to the Maps key's referrer list and Firebase authorized domains.

## 6. Security checklist
- Key restricted by referrer + API list; budget alerts on; quotas set.
- `firestore.rules` published (owner-only).
- HTTPS everywhere; no secrets in the repo (`.env` is git-ignored; Firebase web config is public by design).
- No VIN or other vehicle identifier is collected or stored.
- Service worker does not cache Google API responses.
