# Compatibility matrix

Legend: ✅ works and tested here · 🟡 works, with caveats · 🧪 implemented, needs a real bike/key to confirm · ❌ not possible in this platform · ❓ unknown

## Feature × platform

| Feature | Chrome Android | iPhone (Safari/Chrome) | iPhone native app (free-signed) | Desktop Chrome/Edge | Notes |
|---|---|---|---|---|---|
| Install as PWA | ✅ | 🟡 Add to Home Screen | 🟡 sideload .ipa (7-day re-sign) | ✅ | |
| Google map, search, routing, ETA, alternatives | 🧪 | 🧪 | 🧪 (needs key; referrer `https://localhost/*`) | 🧪 | Needs `VITE_GOOGLE_MAPS_API_KEY`; engine/parser tested with fixtures and a synthetic route |
| Live traffic duration | 🧪 | 🧪 | 🧪 | 🧪 | Car routing only (`TRAFFIC_AWARE`) |
| Two-wheeler routing | 🧪 | 🧪 | 🧪 | 🧪 | Google offers it only in some countries; auto-falls back to car routing |
| GPS position + turn-by-turn on phone | ✅ (simulated) 🧪 (real GPS) | 🧪 | 🧪 background location mode, locked-screen **unverified** | 🧪 | Screen must stay on |
| Voice guidance | ✅ | 🟡 needs user gesture/unmuted | 🧪 background audio mode, **unverified** when locked | ✅ | Speech synthesis |
| Off-route detection and re-route | ✅ | ✅ | ✅ | ✅ | 3 consecutive fixes > 45 m; handles GPS gaps |
| Multi-stop trip | 🧪 | 🧪 | 🧪 | 🧪 | Google disallows alternatives with stops |
| Nearby fuel / workshops / hospitals / police | 🧪 | 🧪 | 🧪 | 🧪 | Places API (New); "workshop" uses a text query (no motorcycle-repair type exists) |
| Phone locked / in pocket | ❌ | ❌ | 🧪 intended via background modes; **unverified** | – | Browsers suspend; needs native |
| Bluetooth scan + connect (BLE) | 🟡 | ❌ | 🧪 CoreBluetooth, lists all services | 🟡 | Web Bluetooth: Chrome/Edge/Samsung only |
| Bluetooth signal (RSSI) | 🟡 | ❌ | 🧪 | 🟡 | `watchAdvertisements` where available |
| Remember + reconnect device | 🟡 | ❌ | 🧪 | 🟡 | Needs persistent-permission support; page must be open |
| Read standard device info / battery from a BLE device | ✅ (mock) | ❌ | 🧪 | ✅ (mock) | Only if the device exposes those services |
| Bluetooth Classic devices (older MY RIDE bikes) | ❌ | ❌ | ❌ | ❌ | Not available to browsers |
| **Turn-by-turn on the Gen 3 TFT from the web app** | 🧪 experimental, unverified | ❌ | 🧪 **experimental, unverified** (`BCCU_PORT.md`) | ❌ | Encrypted, undocumented, needs native |
| Simulated TFT | ✅ | ✅ | ✅ | ✅ | |
| Companion bridge (ws://127.0.0.1) | ✅ (mock) | ❌ | ❌ not needed | ✅ | Chrome may prompt for local-network permission |
| Accounts (email/Google/reset) | 🧪 | 🧪 | 🧪 | 🧪 | Firebase; otherwise on-device mode |
| Garage, maintenance, fuel, trips, favourites | ✅ | ✅ | ✅ | ✅ | |
| Live odometer / fuel level / temperature | ❌ | ❌ | ❌ | ❌ | No verified interface (Navigator Gen 3 reports the dash rejects telemetry writes). Manual entry provided |

## Motorcycle models

| Model | TFT + Bluetooth | Third-party dash navigation | Evidence |
|---|---|---|---|
| 250 Duke 2025–26 | Yes (5" TFT, BT, nav) — manufacturer | **Unverified** | Manufacturer release; absent from community project model lists |
| 390 Duke Gen 3 | Yes — manufacturer | Community-reported (KTMnav) | Per-firmware; not tested by me |
| 200 Duke (2024+) | Yes — manufacturer | Unverified | |
| 390 Adventure | Yes — manufacturer | Community-reported (2025 model worked in Navigator Gen3) | Best-tested model |
| Other | Varies | Unverified | |

Rule used in the app: a badge says *Manufacturer-listed*, *Community-reported* or *Unverified*. Nothing is marked "supported" without a source.
