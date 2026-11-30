# Architecture

```
┌──────────────────────────── PWA (React + TS + Tailwind, Vite) ───────────────────────────┐
│ pages: Navigate · Garage · Connect · Places · Rides · Maintenance · Settings · Login      │
│                                                                                           │
│ state/nav.ts  ── orchestrates ──►  lib/nav/engine.ts   (pure, tested turn-by-turn engine) │
│    ▲   ▲                              ▲        │ DashPayload (compact snapshot)          │
│    │   │ fixes                        │        ▼                                          │
│ GPS │  lib/nav/simulator.ts (fake GPS)   lib/ble/dashLink.ts  ── adapters ──┐             │
│ watchPosition                                                                ├─ SimulatedTFT (in app)
│                                                                              ├─ CompanionBridge → ws://127.0.0.1 → native app → dash
│ lib/maps: loader · routes (Routes API v2) · places (Places API New)          └─ KtmGen3 (NOT AVAILABLE placeholder)
│ lib/ble:  webBluetooth (scan/connect/diagnostics) · store (state, reconnect, RSSI)         │
│ lib/auth: Firebase Auth (lazy)   lib/data: Firestore or localStorage repo (same API)       │
└────────────────────────────────────────────────────────────────────────────────────────────┘
        Google Maps Platform (JS API, Routes, Places)        Firebase Auth + Firestore (optional)
```

## Key decisions
- **Own navigation engine on Google's Routes API.** Google offers no web turn-by-turn SDK (its Navigation SDK is native, Enterprise-priced). Routes API returns steps with maneuver enums + encoded polylines; the engine snaps GPS to the polyline, tracks the current step, speaks cues at ~400/150/30 m, detects off-route, and exposes a `DashPayload`.
- **Engine is pure.** It knows nothing about GPS, Google or Bluetooth, so the same code drives the UI, voice, simulator, tests and any dash adapter.
- **Adapters report their own status** (`simulated` / `experimental` / `unavailable`) and the UI shows it — we never imply a bike link works when it doesn't.
- **No VIN anywhere.** The `Bike` model is nickname + model + year + manual odometer.
- **Data layer swap.** `repo()` returns Firestore (signed in) or localStorage (on device) with one interface; `firestore.rules` restricts each user to `users/{uid}/**`.
- **No offline caching of Google responses** (service worker `runtimeCaching: []`) — Google's terms restrict it.
- **Lazy Firebase.** Loaded only if configured (initial JS ≈ 108 kB gzip).

## Data model (Firestore: `users/{uid}/…`)
`bikes`, `places` (home/work/favourite/recent), `trips`, `maintItems`, `serviceRecords`, `fuel`, `contacts`.

## Dash payload (what any adapter receives)
```ts
{ kind: 'turn'|'idle'|'arrived'|'rerouting', maneuver: Maneuver, distanceToTurnM, roadName,
  etaMs, remainingDistanceM, remainingDurationS, speedKmh }
```
