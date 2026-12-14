# Speed Cameras for iDrive 8

A standalone MGU app that warns of speed cameras ahead **on the head-up display**. It installs with
[MGU Store](https://github.com/robertnisipeanu/mgu-store) as a repo tree source.

| HUD, under the limit | HUD, over the limit |
|---|---|
| ![](speedcam/hud-ok.png) | ![](speedcam/hud-over.png) |

*Black is see-through on the HUD: only the symbol, distance and sign show, above the HUD's own speed bar.*

| App | id | Version |
|---|---|---|
| Speed Cameras | `sheyar_speedcam` | 1.0.0 |

- **On the HUD:** when a camera is ahead (800 m by default), a camera symbol, the distance counting down, and the
  camera's speed limit as a road sign. The distance and sign turn **red** while you drive faster than the limit.
  Gone once you pass it.
- **Gong:** BMW's own gong once at 500 m and twice at 200 m (Settings: on / off).
- **Runs by itself** from the car's start: you don't need to open the app.
- **Cameras:** OpenStreetMap's speed cameras for Iraq, downloaded in the car (needs internet, `mgu-uplink`) and
  updated weekly, plus **your own**: drive to a camera, open the app, press **Add camera here** (the limit comes from
  Settings → Limit for cameras I add). **Remove my camera here** removes yours within 100 m.
- **The app's screen:** the same card as the HUD, and what the app sees (GPS, speed, HUD, how many cameras).

## Not tested on a car
None of this has run on a car yet. Untested: the GPS position on iDrive 8 (the interface is the one
[bmw-hud-nav](https://github.com/bigfu-99/bmw-hud-nav) reads on iDrive 7), the card on the iDrive 8 HUD, and the gong.
The app's screen shows GPS and HUD state, so the first drive tells which part needs work. A camera on the other side
of the road also alerts (the camera's direction is not checked yet).

## Install (car)
1. The car needs root access and MGU Store installed, with the `robertnisipeanu/idrive-apps` source (for
   **Cluster renderer**, which draws on the HUD; the Store installs it with this app).
2. In the Store: **Settings → Add source** → enter this repository, follow `main`.
3. Install **Speed Cameras**, restart the head unit when asked.

The head unit builds the app itself (`mgu-repo.json` → `kit/tools/build.py`). No BMW SDK or firmware file is in
this repository.

## Build, test and preview on a PC
```
node apps/sheyar_speedcam/cams.js && node apps/sheyar_speedcam/gps.js && node apps/sheyar_speedcam/list.js
python3 kit/tools/build.py --preview-only sheyar_speedcam
node kit/tools/preview.js dist/sheyar_speedcam preview/out wait=3 render
```

## Where the data and code come from
- Camera locations: © OpenStreetMap contributors, ODbL (downloaded in the car from the Overpass API). Waze's and
  other apps' camera lists are not used: they have no public feed and their terms forbid copying them.
- `apps/sheyar_speedcam/*.js`: new. The GPS interface name is taken from bmw-hud-nav (MIT); the gong request is
  the one robertnisipeanu's Maps on cluster sends.
- `cluster_render_client.js`: Robert Nisipeanu, MPL-2.0, unchanged (from `idrive-apps/native/cluster-render/js`).
- `kit/`: the MGU App Kit (cauliflowermossgrape/idrive7-apps, MIT, see `kit/LICENSE`, `kit/UPSTREAM.md`).

MIT licence (except `cluster_render_client.js`, MPL-2.0), see `LICENSE`. Not made or endorsed by BMW. Use at your
own risk; obey the speed limits whatever the app shows.
