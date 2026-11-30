# RideLink — free motorcycle navigation & Bluetooth companion (PWA)

Independent project; **not affiliated with KTM**. Free for riders: no ads, subscriptions or VIN.

**Read first:** [`docs/FEASIBILITY.md`](docs/FEASIBILITY.md). Short version: a plain browser cannot reliably put Google Maps on a Gen 3 TFT (encrypted dash link; no iOS Web Bluetooth; no background execution). So RideLink also ships as a **free iPhone app** (Capacitor shell, built on GitHub's free Macs, signed with your free Apple ID — [`docs/IOS.md`](docs/IOS.md)), and includes an **experimental, unverified** dashboard link ported from an MIT project ([`docs/BCCU_PORT.md`](docs/BCCU_PORT.md)).

## What's new (v2)
- **Motorcycle routes for Sri Lanka**: Google two-wheeler mode, live-traffic ETA, coloured traffic on the line, Fastest/Shortest badges, turn list per route.
- **Expressways blocked**: motorcycles may not use Sri Lankan E-roads. Avoid-highways and avoid-tolls are on, and every route is re-checked; any route that touches an expressway is never shown or sent to the dashboard (`src/lib/maps/bikeRules.ts`).
- **Fast location**: instant Wi-Fi/mobile fix, upgraded to GPS; accuracy shown on screen.
- **New home screen**: Where-to search, quick tiles (fuel, workshop, food, hospital, police, ATM), park-here / find-my-bike, share location, SOS (1990 ambulance, 119 police), expandable animated bottom sheet.
- **Garage**: number plate (Sri Lankan format), up to 12 photos per bike (stored on the phone), colour, tank size and range.
- **Google Maps key can be pasted in Settings**, no rebuild needed.

Google bills live-traffic routing at a higher SKU than basic routing, but one rider stays well inside the free monthly cap. Google requires a billing account to issue a key.

## What works today
- Google Maps (JS API), search (Places New), routing (Routes API v2, two-wheeler where offered, alternatives, traffic, avoid options, multi-stop)
- Turn-by-turn engine: snapping, next-turn distance, ETA/remaining, voice, off-route → reroute, arrival, GPS-gap recovery, wake lock
- Simulator + simulated TFT + mock companion; trip history & stats
- Web Bluetooth: scan, connect, remember/reconnect, RSSI, diagnostics, GATT lab
- Accounts (Firebase email + Google + reset) or on-device mode; garage (no VIN), maintenance reminders, service/tyre history, fuel log, favourites/home/work/recents, nearby fuel/workshop/hospital/police, consent-based location share
- Dark/light, widgets, safety lock, speed alert, PWA install
- "Open in Google Maps app" hand-off (for dashboard-mirroring apps on Android)

## Not available (and why) — see `docs/COMPATIBILITY.md`
Proven turn-by-turn on the real TFT (the experimental link exists but is **untested on a bike**); iPhone Bluetooth/background behaviour from the browser (use the native app); live odometer/fuel/temperature.

## Run
```bash
cp .env.example .env   # optional keys; blank = offline demo
npm install && npm run dev
npm test && npm run build
npm run ios:sync && npm run ios:open   # Mac only; no Mac: use the GitHub Actions workflow, see docs/IOS.md
```
Docs: `FEASIBILITY` · `COMPATIBILITY` · `ARCHITECTURE` · `DEPLOY` (costs, keys, hosting) · `TESTING` (incl. physical-bike plan) · `COMPANION` · `IOS` · `BCCU_PORT`.

## Layout
```
src/lib/nav      engine, simulator, synthetic routes, voice, types
src/lib/maps     loader, routes (Routes API), places (Places API New)
src/lib/ble      backends (web/native), store, dashLink (adapters), bccu/ (experimental dash protocol)
ios/             Capacitor iOS project  ·  .github/workflows/ios-unsigned.yml
src/lib/auth|data  Firebase (lazy) / repo (Firestore | localStorage), models, maintenance
src/state        nav orchestration, settings, data hooks
src/pages        Navigate Garage Connect Places Rides Maintenance Settings Login
tests/           vitest   tools/mock-companion.mjs
```
