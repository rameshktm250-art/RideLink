# RideLink on iPhone — free, no paid Apple Developer account

RideLink in Safari cannot use Bluetooth (iOS has no Web Bluetooth) and stops when the screen locks. So on iPhone it runs as a
small **native shell** around the same web app (Capacitor), which adds CoreBluetooth, background location and background voice.
You install it on **your own phone** with a **free Apple ID**. No $99 programme, no App Store.

> **Status: not yet built or run by the author** (no Xcode/macOS available while writing it). The first CI run is the real test.
> The honest limits are in §5.

## 1. What it costs
| Item | Cost |
|---|---|
| Building the .ipa on GitHub's macOS runner | **Free in a public repo.** In a private repo it uses your monthly allowance, and macOS minutes count 10× (see Sources). |
| Signing with a free Apple ID (Sideloadly / AltStore / SideStore) | Free |
| Apple Developer Program | **Not needed** |
| Google Maps key | Optional; see `DEPLOY.md` (free monthly cap per SKU). Without it the app runs in demo mode. |

Free-Apple-ID limits (these are Apple's, not ours): the app **expires after 7 days** and must be re-signed, and you can have about
**3 sideloaded apps** at a time.

## 2. Path A — you have no Mac (Windows/Linux PC or just a phone)
1. Put this project in a **GitHub repo** (public = free Mac minutes; but see the privacy note below).
2. *Optional:* Settings → Secrets and variables → Actions → add `VITE_GOOGLE_MAPS_API_KEY` (and `VITE_GOOGLE_MAP_ID`, Firebase values) if you want live Google data.
3. Actions tab → **iOS unsigned IPA** → *Run workflow*. When green, download the artifact `RideLink-unsigned-ipa` and unzip it to get `RideLink-unsigned.ipa`.
4. Sign and install it with a free tool, using your free Apple ID:
   - **Sideloadly** (Windows/macOS): plug the iPhone in, drag the .ipa in, enter your Apple ID, Start.
   - **AltStore** or **SideStore** (refresh every 7 days, SideStore can refresh without a computer once set up), or **iloader**.
5. iPhone: *Settings → General → VPN & Device Management → your Apple ID → Trust*. On iOS 16+ also enable **Developer Mode** (*Settings → Privacy & Security*).
6. Open RideLink. Allow Location (**Always**) and Bluetooth.

**Privacy note:** in a public repo anyone signed in to GitHub can download the artifact, and a Maps key compiled into the app is visible inside it. Use a key restricted to HTTP referrer `https://localhost/*` and to the APIs you need, or use a private repo, or leave the key out.

## 3. Path B — you have a Mac
```bash
npm install
npm run ios:sync      # builds the web app and copies it into ios/
npm run ios:open      # opens Xcode
```
In Xcode: *App* target → *Signing & Capabilities* → tick *Automatically manage signing*, Team = your **Personal Team** (free Apple ID), change the Bundle Identifier to something unique (e.g. `app.ridelink.<yourname>`). Plug in the iPhone, choose it, Run.

## 4. Using it
- **Connect → Scan & connect** picks your bike through CoreBluetooth. The page says *Native Bluetooth (CoreBluetooth)* and lists **all** services (a browser cannot).
- **Start dashboard link** (experimental) performs the handshake; first time, approve the prompt **on the bike**. See `BCCU_PORT.md`.
- Navigation uses RideLink's own engine and Google Routes. **iOS cannot read Google Maps' notifications**, so "mirror Google Maps to the dash" (the Android trick) is impossible on iPhone.
- **Refreshing every 7 days:** re-sign the *same* .ipa with the *same* Apple ID, **without deleting the app first**. Deleting loses on-device data. Signing in with an account (Firebase) keeps your garage and trips in the cloud.
- **Browser-only fallback:** the free **Bluefy** browser adds Web Bluetooth on iPhone. You can use Connect there, but the page must stay open and the screen on; no background.

## 5. What is *not* verified (read before relying on it)
| Unverified | Why it matters |
|---|---|
| The workflow's `xcodebuild` step succeeds on the first run | Written without a Mac; the log will show what to fix (scheme name, SPM resolution). |
| Free signing accepts the Info.plist background modes (`location`, `bluetooth-central`, `audio`) | They are plist keys, not paid entitlements, so I expect yes, but I have not seen it. |
| JavaScript keeps running with the screen locked | The location plugin is meant to keep the app alive, but a WKWebView can still be suspended. **Test with the simulator route and a locked phone** (`TESTING.md` §D2). If it freezes, keep the screen on in a holder. |
| The bike's encrypted link bonds via iOS | Expected to prompt on the first encrypted access. Unproven. |
| The dash accepts RideLink at all | `BCCU_PORT.md`. |
| Data survives a re-sign | Should, if the bundle id is unchanged. Not tested. |

## 6. Likely fixes if CI fails
- *"scheme App not found"*: run `xcodebuild -list -project ios/App/App.xcodeproj` in the workflow and use the printed scheme.
- *Swift package resolution error*: re-run `npx cap sync ios`; make sure `ios/App/CapApp-SPM` is committed.
- *`public` folder missing*: `npm run build` must run before `cap sync` (the workflow does).
- *Sideloadly says the bundle id is taken*: change `appId` in `capacitor.config.ts` (and re-run sync).

## Sources
- Free-Apple-ID sideloading limits (7 days, ~3 apps): AltStore docs https://faq.altstore.io/altstore-world/your-altstore ; Engadget https://engadget.com/2315074/how-to-sideload-apps-ios-even-in-united-states/
- Actions cost: https://docs.github.com/en/billing/concepts/product-billing/github-actions
