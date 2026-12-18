# Universal Beasts

An original wobbly-ragdoll party brawler for **Android and iOS**. Punch, grab and hurl
the other beasts off the arena. The last beast standing wins the round, and the first to 3 round wins is the **Universal Beast**.

**Beasts:** Mochi (long ears), Brick (horns), Pip (antenna), Gloop (fin).
**Arenas:** Jelly Docks (bobbing raft over the sea), Sky Lifts (moving elevators), Conveyor Foundry (belts pushing you toward molten metal).

## Controls

| Action | Touch | Keyboard | Gamepad |
|---|---|---|---|
| Move | ◀ ▶ | A/D or ←/→ | Left stick / D-pad |
| Jump | JUMP | W or ↑ | A |
| Punch | PUNCH | F or K | X / RB |
| Grab (hold) | GRAB | G or L | B / triggers |
| Lift what you grabbed | hold GRAB + JUMP | grab + jump | grab + A |
| Throw | let go of GRAB | release grab | release |

Punches to the head do more damage. Enough damage knocks a beast out cold. A knocked-out beast goes limp, so you can lift it and throw it off the edge.

## Project layout

- `www/index.html` is the whole game (canvas + custom verlet ragdoll physics, no dependencies)
- `android/`, `ios/`: native Capacitor projects (landscape-only, fullscreen)
- `.github/workflows/build-apps.yml` builds the APK and IPA in GitHub Actions

## Getting the APK / IPA

Every push runs the **Build APK & IPA** workflow. Open the run on the repository's *Actions* tab and download:

- `UniversalBeasts-android` → `UniversalBeasts.apk`, a debug-signed build that installs on any Android phone (allow "install unknown apps").
- `UniversalBeasts-ios` → `UniversalBeasts-unsigned.ipa`. iOS only runs signed apps, so sign it before installing: use AltStore/Sideloadly with your Apple ID, or add your Apple developer certificate and provisioning profile to the workflow for TestFlight/App Store builds.

Pushing a tag like `v1.0.0` also attaches both files to a GitHub Release.

## Building locally

Requires Node 24+.

```bash
npm ci
npx cap sync
npx cap open android   # Android Studio → Build APK
npx cap open ios       # Xcode (macOS) → Product → Archive
```

To play-test in a browser, just open `www/index.html`.
