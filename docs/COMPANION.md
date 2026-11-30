# Companion bridge (the smallest native piece)

A web page cannot hold a dash link in the background or read the dash protocol. If you (or a contributor) build a small **Android foreground service**, the PWA can drive it over localhost.

## Wire format (ours, JSON text frames, `ws://127.0.0.1:8765`)
```jsonc
// PWA → companion, once on connect
{ "v": 1, "type": "hello", "app": "ridelink" }

// PWA → companion, ~1 per second while navigating
{ "v": 1, "type": "nav", "payload": {
    "kind": "turn",                 // turn | idle | arrived | rerouting
    "maneuver": "TURN_RIGHT",       // Google Routes API maneuver enum
    "distanceToTurnM": 420, "roadName": "Church Street",
    "etaMs": 1764500000000, "remainingDistanceM": 3100, "remainingDurationS": 540, "speedKmh": 38 } }
```
Test without a phone: `node tools/mock-companion.mjs` then press **Connect** under *Companion bridge* on the Connect page.

## What the companion must do (not included)
1. Foreground service + Nearby-devices permission; hold the BLE link to the dash.
2. Translate `payload` into whatever the dash accepts. **That protocol is not public.** Options: reuse an MIT-licensed open-source driver (e.g. Navigator Gen 3) — check its licence and its tested models; or capture traffic from your own bike with Android's HCI snoop log.
3. Serve the WebSocket on `127.0.0.1` only.

## Browser caveats
- Chrome generally allows `ws://127.0.0.1` from an HTTPS page, but recent Chrome versions may show a "local network access" prompt.
- Safari/iOS will not do this; iPhone needs a fully native app.
