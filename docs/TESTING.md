# Testing plan

## A. Automated (run anywhere)
`npm test` — 17 tests: polyline codec, projection/off-route maths, turn generation, step/remaining tracking, voice cue once-per-band, reroute debouncing, arrival, accuracy filtering, Routes-API response parsing, maintenance due logic, fuel stats, formatting, hex parsing.

## B. Simulator (no bike, no key)
1. Open the app → *Continue on this device only* → Navigate → **🧪 Test loop** → **Simulate**.
2. Check: turn arrows/distances count down, voice cues at ~400/150/30 m, the **Simulated TFT** mirrors the phone, **Off-route** triggers "Rerouting" and a new route, arrival ends the run and logs it under *Rides → Simulated runs*.
3. `node tools/mock-companion.mjs`, press **Connect** under *Companion bridge*, run a simulation: each second a `nav …` line appears in the terminal.

## C. Real Google (needs your key)
1. Search a nearby address; confirm 1–3 route options, ETA, traffic note.
2. Tap map → pin → route. Add a stop. Toggle avoid highways/tolls.
3. Ride/walk a short real route with the screen on: arrows and distances follow you; deviate on purpose → reroute.
4. Check the Google Cloud console for call counts to confirm cost expectations.

## D. Bluetooth diagnostics on Android (no dash protocol needed)
Phone: Chrome on Android, HTTPS, Bluetooth + Location + Nearby devices allowed.
1. **Warm-up with a known BLE device** (a fitness band, a BLE beacon app, another phone running nRF Connect advertising). *Connect → Scan & connect* → pick it → confirm diagnostics, RSSI, then switch the device off/on to watch reconnect.
2. **Then the bike**, parked, ignition on, dashboard Bluetooth/connectivity menu open. Scan with *Show all* ticked; note the advertised name(s). Select the bike.
3. Expected outcomes and what each means:
   - *Not in the chooser:* bike not advertising to new centrals (already connected to another phone/app — disconnect it first) or in the wrong menu.
   - *Chooser shows it, connect fails with "GATT"/"NetworkError":* the dash requires a bonded, authorised phone. Pair first through the bike's menu / Android Bluetooth settings; retry. If it still refuses, the link is protected — stop here; that is the manufacturer's boundary.
   - *Connects, diagnostics empty:* the dash exposes only vendor services. Their UUIDs are not public; see E.

## D2. iPhone native app (free signing)
Needs the .ipa from the GitHub workflow (`IOS.md`). Test in this order and write down what happens:
1. Install, open, allow Location (**Always**), Bluetooth. Check the Connect page says *Native Bluetooth (CoreBluetooth)*.
2. Simulator route with the screen on → then lock the phone for 2 minutes → unlock: did voice keep playing and did progress continue? (**This is the key unverified claim.**)
3. Warm-up BLE device, then the bike (parked, ignition on). *Scan & connect*; confirm all services are listed.
4. **Start dashboard link**. First time: approve the prompt on the bike. Expect `[dash] Authenticated` in the log, and the dash greeting/turn info. Any other result: copy the log, do not retry in a loop.
5. Day 7: the app stops launching. Re-sign with the same Apple ID; check your data (garage, trips) survived (it should; see `IOS.md`).

## E. Protocol discovery (optional, advanced, your own bike, parked)
Goal: learn which services exist and what *reads/notifications* look like, **without writing**.
1. Android → Developer options → **Enable Bluetooth HCI snoop log**; pair the bike with the *official app* and run a short navigation; pull the log (`adb bugreport`), open in Wireshark. This is your own traffic on your own devices.
2. Take UUIDs seen there, *Declare* them in the **GATT lab**, reconnect, and use **Read/Subscribe**.
3. Leave **writes off**. Writing unknown bytes to a dashboard can leave it in an odd state; only enable after you understand a message, and never while riding.
4. A community protocol port already ships as an EXPERIMENTAL adapter (`lib/ble/bccu/`, see `BCCU_PORT.md`). Compare your own capture against it. Only after it passes §F on your bike should anyone call it verified; record model and firmware.

## F. Pass/fail gate for "KTM dash navigation" (do not claim support earlier)
- Reproduced on a physical **250 Duke (2026)** across ≥3 ignition cycles, with firmware version recorded.
- Works without the official app running and without any account.
- Reconnects automatically after ignition cycle.
- Fails safe (no dash errors) if the phone disconnects mid-route.

## G. Rider-safety acceptance
- Above ~15 km/h only **End** is operable; start/pair only when parked; voice works with a helmet comms or earphones.
