# Universal Beasts

A 3D wobbly-ragdoll party brawler for **Android, iOS and the web**. Punch, grab, lift and hurl
the other beasts off the arena. The last beast standing wins the round.

- **Third-person camera** behind your beast: drag the screen (touch), move the mouse (click to lock),
  or use the right stick to look around. Movement follows the camera. Spectate other beasts when you are out.
- **3D active-ragdoll physics** (cannon-es, 120 Hz): every beast is 11 jointed bodies held up by
  "muscles". They wobble, stumble, get dizzy and knocked out cold. You can jab, charge up haymakers,
  dropkick, grab, lift and throw, grab ledges and climb up. Crates, barrels, cones, toy blocks and
  balls are loose physics props.
- **Online multiplayer:** the server runs the physics for everyone (no desyncs, no cheating),
  and phones send inputs and draw the result. Quick Match fills rooms with bots, and private rooms
  work with a code you share with friends.
- **Accounts:** sign up with a username and password (stored as salted scrypt hashes). Your coins, items,
  wins and equipped look are saved on the server and follow you to every device.
- **Training mode:** an endless gym with practice dummies that respawn, and a **mod menu** for hit power,
  knockback, gravity, jump height, run speed, slow motion, number of dummies, one-hit KO, god mode, dummies
  that fight back, and iron grip.
- **Sound:** punches, haymakers, dropkicks, whooshes, splashes and knockouts are synthesised live with Web Audio
  (layered thumps, fabric impacts and transients), so there are no audio files and nothing to license.
- **Locker & shop:** skins, colours and hats bought with coins earned online (+10 per round, +50 per win).
  The default **Plush** skin is fuzzy, worn fabric with round bear ears, flat black eyes, a stitched nose and smile,
  and seams. Patchwork, Knitted and Smooth skins are also available. Every texture is painted procedurally at runtime.
- **Offline practice** vs bots, no server needed.
- **Arenas:** Jelly Docks (piers, a lighthouse, boats and buoys), Sky Lifts (moving elevators high
  above a city), Conveyor Foundry (belts pushing you toward molten metal, a crucible and smokestacks),
  Toy Attic (moonlit attic floor with a hole in the middle, a toy chest, shelves and a toy train).
- **Settings:** camera speed, invert Y, graphics quality, volume and vibration.

The beast model is `www/assets/beast.glb`, a Mixamo-rigged character supplied by the project
owner. Make sure you have the rights to ship it in a published app.

## Controls

| Action | Touch | Keyboard / mouse | Gamepad |
|---|---|---|---|
| Move | left joystick | WASD / arrows | left stick |
| Jump | JUMP | Space | A |
| Look | drag anywhere | mouse (click to lock), Q / E | right stick |
| Jab / haymaker | tap / hold PUNCH | J, F or left click (tap / hold) | X / RB |
| Dropkick | PUNCH in the air | jump, then J | jump, then X |
| Left / right arm (hold) | L / R | left / right click (or Z / X) | LB+LT / RB+RT |
| Both arms (hold) | L+R | Shift, K or G | both |
| Lift someone | hold L + R on them | both arms | both arms |
| Climb a ledge | hold L + R on it, then JUMP | both arms + Space | both arms + A |
| Throw | let go while lifting (or swing an arm and let go); PUNCH while lifting hurls. Dizzy beasts fly further | | |
| Stretch someone | grab them with another player and pull in opposite directions | | |
| Swing your arms | hold L / R / L+R and slide your finger on the button | move the mouse (camera) | right stick |

A raised arm points where the camera looks, so look up to reach up and down to reach low. Whatever a raised hand touches, it grabs.

Head punches hurt more. Enough damage knocks a beast out, and a knocked-out beast is easy to lift and throw.

## Project layout

```
www/                 the game client (also bundled into the APK/IPA)
  index.html         UI: menu, login, username, locker, HUD, touch controls
  js/main.js         app shell, modes, events, sounds
  js/render.js       three.js rendering; skins the GLB onto the ragdoll
  js/net.js          server API, Discord login, online interpolation
  js/input.js        touch joystick/buttons, keyboard, gamepad
  shared/sim.js      the physics game itself (runs on server AND offline)
  shared/items.js    shop items and prices
  shared/rig.js      joint positions extracted from the model (tools/extract_rig.py)
  vendor/            three.js + cannon-es browser builds (tools/vendor.sh)
server/              Node game server: rooms, Discord OAuth, accounts (JSON file DB)
android/ ios/        Capacitor native projects (landscape, fullscreen, deep links)
```

## Accounts and online play on Supabase (free, no server)

The app is set up to use the Supabase project in `www/supabase-config.js`:
- **Accounts:** username + password via Supabase Auth. Coins, items and wins live in a `profiles` table that
  players can read but only change through database functions (`buy_item`, `equip_item`, `claim_reward`).
- **Online matches:** Supabase Realtime. The first player in a room hosts it: their phone runs the physics and
  sends snapshots to the others. If the host leaves, the next player takes over.

One-time setup in the Supabase dashboard:
1. **SQL Editor → New query**: paste all of `supabase/schema.sql` and press **Run**.
2. **Authentication → Sign In / Providers → Email**: turn off **Confirm email**.

Trade-offs: matches can lag for everyone except the host, and coin rewards come from players' devices (limited
to one reward every 20 seconds). The Node server below is still there if you want server-run matches instead.

## Deploy the server (so accounts and online play work)

**Render (easiest, about $7/month):** sign in at render.com with GitHub, choose **New → Blueprint**, and pick
this repo. `render.yaml` creates the server plus a 1 GB disk, so accounts survive restarts. When it is live,
copy its address (like `https://universal-beasts-xxxx.onrender.com`).
Render's free plan works too, but it has no disk, so accounts are wiped whenever the server restarts.

**Railway:** New Project → Deploy from GitHub repo. It finds the `Dockerfile`. Add a Volume mounted at `/data`,
then Settings → Networking → Generate Domain.

**Point the apps at it:** in the GitHub repo, go to Settings → Secrets and variables → Actions → Variables and add
`UB_SERVER_URL` set to the server address (with `https://`, no trailing slash). Then re-run the build workflow.
The web version is served by the server itself at the same address.

## 1. Run the server

```bash
npm ci
DISCORD_CLIENT_ID=... DISCORD_CLIENT_SECRET=... PUBLIC_URL=https://your-server.example npm start
```

Or with Docker (any host that runs containers: Fly.io, Render, Railway, a VPS…):

```bash
docker build -t universal-beasts .
docker run -p 8080:8080 -v beasts-data:/data \
  -e PUBLIC_URL=https://your-server.example \
  -e DISCORD_CLIENT_ID=... -e DISCORD_CLIENT_SECRET=... universal-beasts
```

The server needs **HTTPS** in production (phones refuse plain HTTP). Most hosts above provide it.
Opening the server URL in a browser also lets you play the web version.

| Variable | Meaning |
|---|---|
| `PUBLIC_URL` | the public https address of the server |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | from your Discord application |
| `PORT` | listen port (default 8080) |
| `DATA_DIR` | where accounts are saved (default `./data`; mount a volume in Docker) |

## 2. (Optional) Discord login

Username/password accounts work out of the box. Discord sign-in is still supported by the server
if you want it, but the app no longer shows the button.


1. Go to https://discord.com/developers/applications → **New Application**.
2. **OAuth2** → copy the **Client ID** and reset/copy the **Client Secret**.
3. **OAuth2 → Redirects** → add `https://your-server.example/auth/discord/callback`
   (the server prints the exact URI at startup).
4. Start the server with those values. The game only requests the `identify` scope (username + avatar).

On phones, login opens in the system browser and comes back to the app through the
`universalbeasts://` link. On the web it returns to the page.

## 3. Build the APK and IPA

Every push runs **Build APK & IPA** in GitHub Actions. Before that, set the repository
**variable** `UB_SERVER_URL` (Settings → Secrets and variables → Actions → Variables) to your
server's https address, so the apps know where to connect.

- `UniversalBeasts-android` → `UniversalBeasts.apk` (debug-signed, installs on any Android).
- `UniversalBeasts-ios` → `UniversalBeasts-unsigned.ipa`. Sign it with AltStore/Sideloadly, or
  add your Apple certificate and profile to the workflow for TestFlight/App Store.

Pushing a tag like `v1.0.0` attaches both to a GitHub Release.

## Developing

```bash
npm ci && npm start          # http://localhost:8080 — web build + server, guests can play online
npm run vendor               # after upgrading three / cannon-es
python3 tools/extract_rig.py www/assets/beast.glb www/shared/rig.js   # after changing the model
```
