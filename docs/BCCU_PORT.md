# Experimental Gen 3 dashboard link (BCCU port)

**Status: EXPERIMENTAL and UNVERIFIED on hardware.** RideLink's author has no bike to test on. Everything below is a port of
another project's code, checked only for internal consistency by unit tests (a fake bike built from the same primitives).
Do not treat "the tests pass" as "it works on a Duke". The pass/fail gate is `TESTING.md` §F.

## Provenance
- Source: **NavGen3 / KTM-Nav-GEN3** (`Pavanayi1/KTM-Nav-GEN3`, commit `c4321ad`), **MIT licence**, © 2026 OpenDash contributors. Licence text: `NAVGEN3-LICENSE.txt`.
- Ported files: `BccuCrypto.kt`, the navigation subset of `BccuProtocol.kt`, and the handshake/navigation-write path of `BccuConnectionService.kt`.
- NavGen3's own comments say the protocol was derived from decompiled source of two apps, including the official KTM app. I did not decompile anything; I read NavGen3's published source. Whether reverse-engineering for interoperability with your own bike is acceptable where you live is your call, not mine.

## What it does
`src/lib/ble/bccu/` implements, over the app's `BleBackend` (CoreBluetooth in the iOS app, Web Bluetooth in Chrome/Bluefy):
1. Subscribe to `71ced1ac-0701-…` (auth request), answer the bike's 16-byte nonce with ours (`…0702`).
2. Derive a temporary IV/secret from both nonces; answer `HELLO`, `GENERATE_KEYS`, key-select messages (AES-128-CBC, no padding).
3. On `GENERATE_KEYS`, derive 16 session keys (SHA-512 over rotations of 4 blocks) and store them on this device (`localStorage`, key `rl.bccu.pool.<deviceId>`) for silent reconnects.
4. Write navigation state, turn icon, distance, road, ETA and remaining distance, each AES-encrypted with framing. Only changed slots are rewritten.

## What it deliberately does not do
- It does **not** bypass anything. The keys come from a nonce exchange; on first pairing the **dashboard asks the rider to approve the new phone on the bike**. If it doesn't, the session times out and says so.
- No VIN, no KTM account, no firmware or ECU access, no telemetry/RPC, no handlebar remote. Navigation slots only.
- It never writes unless you press **Start dashboard link** on the Connect page, with the bike connected.

## Known risks and unknowns
| Item | Status |
|---|---|
| Works on a 2026 250 Duke (DPMC-supplied) | **Unknown.** NavGen3 reports a 390 Adventure. |
| iOS CoreBluetooth bonding triggered by the first encrypted access | **Unknown.** Android calls createBond explicitly in NavGen3; on iOS the system prompt is expected when an encrypted characteristic is touched. |
| Dash accepting a second phone while the official app is paired | **Unknown.** Close/unpair the official app first. |
| Roundabout glyph | Generic section 8 icon (LH for left-hand traffic). Real exit numbers are not wired. |
| Screen-locked operation on iOS | Depends on the native shell's background modes (`IOS.md`). **Unverified.** |
| Writes to a dash in an odd state | Test parked first. Switch the bike off/on if the display misbehaves. |

## If it doesn't work
Use the Connect page **log** and **Copy report**; the handshake logs every step (`[dash] …`). Typical failures:
- *Times out after "Received bike nonce"*: the dash rejected the reply. Remove the phone from the bike's paired list, tap **Forget keys**, retry.
- *Nothing after connecting*: another phone/app holds the dash link.
- *Keys stored but the dash prompts again*: the bike forgot this phone. **Forget keys** and pair again.
