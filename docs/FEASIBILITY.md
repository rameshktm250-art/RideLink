# Feasibility assessment — Gen 3 KTM 250/390 Duke dashboards + a free web app

*Research date: 30 Nov 2026. Everything below is labelled **Confirmed** (a source says it), **Community-reported** (open-source projects claim it, not KTM), or **Unverified** (not found / not testable without a bike).*

## 1. Bottom line

| Question | Answer |
|---|---|
| Can a **web app alone** put Google Maps turn-by-turn on the Gen 3 TFT? | **No — not with any verified method.** |
| Can **any** third-party software do it? | **Yes, as native Android apps** (community-reported, tested mainly on the 390 Adventure). |
| Does it need a KTM account / VIN? | The community apps describe no accounts and no VIN step. The gate you hit is in the *official app's* registration, not (as far as anyone has published) in the dashboard's Bluetooth link. **Unverified on a 2026 DPMC-supplied 250 Duke.** |
| Can I bypass manufacturer authentication? | No evidence it is bypassable, and this project does not try. Community apps work by *pairing the phone to the dash like a phone* (physical confirmation on the bike), not by defeating security. |
| Is there an open protocol port in RideLink? | **Yes, experimental.** Ported from NavGen3 (MIT): nonce handshake + AES-encrypted nav slots. **Not verified on any bike by this project**; first pairing needs approval on the dash. See `BCCU_PORT.md`. |
| What did I build? | A real, deployable PWA: Google routing/search, a tested turn-by-turn engine, voice, rerouting, accounts, garage, maintenance, trips, Bluetooth discovery/diagnostics, a simulated TFT and a bridge to a native companion. |

## 2. What the research found

**Dashboards and connectivity (Confirmed).** The 250 Duke and 200 Duke use a 5" TFT derived from the Gen 3 390 Duke with Bluetooth and navigation; KTM says navigation is delivered through the KTM Connect app over the phone's Bluetooth (xBhp/KTM India release, Bajaj press release, 2026 Duke 250 coverage).

**Official app (Observed in your screenshots).** The official app does its own navigation inside the app with a Mapbox-style map and route modes (Fast / Balanced / Twisty / Extreme) plus "Allow in route" toggles. So the official path is *not* "Google Maps → dash". It is "KTM's own engine → dash".

**How third-party apps reach the dash (Community-reported).**
- *KTMnav* (open source, Android): reads the turn arrow, distance and street from **Google Maps' navigation notification** (Android "Notification access") and forwards it to the dash. Gen 3 = "encrypted Bluetooth LE link"; Gen 2 = Bluetooth Classic/RFCOMM. First pairing is confirmed **on the bike's Bluetooth menu**. It says there are no accounts and no cloud. It names the 390 Duke (Gen 3) and 390 Adventure; it does **not** name the 250 Duke.
- *KTM-Nav-GEN3 / Navigator Gen3* (MIT): same technique, tested on a **2025 390 Adventure** only. Google Maps gives no maneuver text, so it classifies the arrow icon with an on-device ML model. Full telemetry (RPM, gear, fuel…) is **rejected by the dash**. Whether a "Connectivity/Tech Pack" activation is required for turn-by-turn is "not fully confirmed".
- *BikeConnect* (Play Store): also reads notifications; lists many models.
- Older MY RIDE bikes used a documented-by-reverse-engineering JSON-over-Bluetooth-Classic protocol; the 250/390 Duke were reported **incompatible** with that older path.

**Not found / could not read.** No public specification of the Gen 3 GATT services, the encryption/bonding scheme or the message format. I tried to read KTMnav's `docs/GEN3-PORT.md` but the fetch was rate-limited — read it yourself before any hardware work.

## 3. Why a browser cannot do it

| Needed for the goal | Browser reality |
|---|---|
| Read Google Maps' guidance | No API. The only route is Android's notification-listener service — **native only**. A web app can instead run **its own** engine on Google's Routes API (what I built). |
| Talk to the dash | Gen 3 uses an encrypted, bonded **BLE** link with an undocumented protocol. Web Bluetooth *can* open GATT connections on Chrome/Edge/Samsung Internet for Android, but only to services declared up front, never Bluetooth Classic, and with no control of bonding. |
| iPhone | **Safari/iOS has no Web Bluetooth** (caniuse: unsupported through iOS 26.5). Every iOS browser uses WebKit. An experimental Safari extension exists (iOS 26+), but I have not tested it and it still would not solve the protocol problem. Your screenshots are from an iPhone — so a web route is closed on your own phone. |
| Phone in pocket | Web pages get no reliable background execution. When the screen locks, geolocation, timers, speech and Bluetooth are throttled or stopped. A Wake Lock can keep the **screen on**, which defeats "phone in pocket". |
| Auto-reconnect | Chrome can re-open a device the user previously granted (`getDevices()`), only while a page is open. |

## 4. Closest reliable designs (smallest first)

1. **Android, available today, no code from you:** use the PWA to plan; tap **"Open in Google Maps app"** (a Maps URL with `dir_action=navigate`); run a community notification-mirror app (KTMnav, Navigator Gen3) to put guidance on the dash. Honest caveat: those apps are third-party, beta, and model coverage for the **250 Duke is unverified**.
2. **Android companion (smallest build):** a tiny Kotlin foreground service that owns the dash link and exposes `ws://127.0.0.1:8765`. The PWA already ships the sender (`CompanionBridge`) and a mock receiver. The companion would either reuse an open-source dash driver (check licences) or you capture the protocol on your own bike. See `COMPANION.md`.
3. **iPhone, free:** a **native iOS app** (own routing engine + CoreBluetooth). iOS cannot read other apps' notifications, so "mirror Google Maps" is impossible there; RideLink's own engine drives the dash instead. The paid Apple Developer Program is **not** required to run it on your own phone: build on GitHub's free macOS runner (or a Mac) and sign with a free Apple ID. Costs of that route: the app must be re-signed every 7 days, and it is limited to a few apps. See `IOS.md`.

## 5. What is and isn't verified in *this* build

- Verified by automated tests/headless browser: routing engine, rerouting, voice cue timing, arrival, GPS-gap recovery, route parsing, maintenance maths, simulated TFT, companion WebSocket bridge, Web Bluetooth connect/diagnostics/reconnect **against a mocked Bluetooth stack**.
- **Not verified:** anything against real Google APIs (no key here), real BLE hardware, a real Gen 3 dash, iOS (build, background behaviour, bonding).
- The "KTM Gen 3 TFT" adapter is a **port of NavGen3's published protocol code** (MIT), marked EXPERIMENTAL. It is covered by unit tests against a fake bike built from the same code, which shows internal consistency only. I did not invent a protocol, and I did not test this one on a bike.
- The iOS build was **not compiled** here (no Xcode/macOS). The workflow and project are untested until you run them.

## 6. Legal / safety notes
- Interoperability work on your own bike is your call; do not tamper with firmware, ECU or safety systems. This project only observes (read/subscribe) unless you tick the explicit "writes" box in the GATT lab.
- No KTM branding is used; the app says it is independent.
- Never operate the phone while riding. The app locks controls above ~15 km/h.
