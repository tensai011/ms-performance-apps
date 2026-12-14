# MS Performance apps, for iDrive 8 (and iDrive 7)

![MS Performance](docs/ms-performance.png)

All MS Performance apps from **one link**. Add this repository once as a source in
[MGU Store](https://github.com/robertnisipeanu/mgu-store) and every app below shows up in the Store's list.

| App | id | Version | What it does |
|---|---|---|---|
| Fuel Cost | `msp_fuelcost` | 1.0.0 | What each drive costs in IQD at your own fuel price |
| Light Show | `sheyar_lightshow` | 1.1.0 | The car's outside lights for meets and videos ([details](docs/LIGHTSHOW.md)) |
| Speed Cameras | `sheyar_speedcam` | 1.1.0 | Speed cameras ahead on the head-up display ([details](docs/SPEEDCAM.md)) |
| M-Copilot | `m_copilot` | 2.0.0 | From M-Copilot ([details](sources/m-copilot/README.md)) |
| Spotify | `spotify` | 2.0.0 | From M-Copilot's repository ([details](sources/m-copilot/README.md)) |
| Sideways | `sideways` | 0.6.8 | Drift analyser, a fixed copy of jaimeen77-cmyk's Sideways (GPL-3.0, [details](sources/sideways-mgu/README.md)) |

## Install (car)
1. The car needs root access and MGU Store installed.
2. In the Store: **Settings → Add source** → `tensai011/ms-performance-apps`, follow `main`. (While the repository is
   private the Store needs a GitHub token for it.)
3. Install the apps you want and restart the head unit when asked.
4. Speed Cameras draws on the HUD through **Cluster renderer** (`robertnisipeanu/idrive-apps`): install it too if it isn't on the car yet.

The head unit builds each app itself (`mgu-repo.json` → `kit/tools/build.py`) with the oap-sdk from an app already on
the car. No BMW SDK or firmware file is in this repository.

## Fuel Cost
![Fuel Cost](docs/shots/fuelcost.png)

- A trip starts with the engine and ends once the engine has been off for 10 minutes (a fuel stop stays one trip).
- Trip cost in IQD, kilometres, litres, IQD per km and L/100 km; totals for today, this week and this month, the last
  trips, and a History page (7 days, 30 days, since install).
- Your fuel price with − / + on the screen (25 IQD a step) or in Settings. A trip keeps the price it was driven at.
- Runs by itself from the car's start. The fuel used is read from the engine unit (read-only, nothing is written).

![History](docs/shots/fuelcost-history.png)

## Not tested on a car yet
Fuel Cost has only run on a PC so far (the screens above are from that, with made-up data). The first drive will show
whether your engine unit gives its fuel rate (the screen says "Fuel rate from the engine unit").

## Build and check on a PC
Python 3 and Node.js, no car needed:
```
node tests/run.js                                   # every self-check
python3 kit/tools/build.py --preview-only msp_fuelcost
node kit/tools/preview.js dist/msp_fuelcost preview/out wait=3 render
```

## How the repository is laid out
- `apps/` with `kit/`: the MS Performance apps, Light Show and Speed Cameras (one shared kit).
- `sources/m-copilot/` and `sources/sideways-mgu/`: those repositories as they were, each with its own kit, build and
  licence (GPL-3.0), because their kits differ from the one above. `mgu-repo.json` lists all three folders, so the
  Store shows every app from this one source.

## Where the code comes from
- New, by MS Performance: every app's `main.js`, `app.json`, `icon.png`; `msp_ui.js`.
- `kit/`: the MGU App Kit by cauliflowermossgrape (MIT), as Queensland Motorsport vendors it ([kit/UPSTREAM.md](kit/UPSTREAM.md)).
- Fuel Cost's `trips.js` and `fuel.js`: unchanged from cauliflowermossgrape/idrive7-apps (`apps/live_data`,
  `apps/redline`, MIT).
- Light Show's `qm_lights.js`, `qm_music.js`, `qm_guard.js`, `strobe.js`, `lamps.js`, `presets.js`:
  from Queensland Motorsport's qm-apps and the MGU App Kit (MIT), as in Light Show.
- Speed Cameras: by sheyar (MIT), from `tensai011/mgu-speedcam`.
- `sources/m-copilot/`: from `tensai011/M-Copilot` (GPL-3.0, its kit MIT), unchanged.
- `sources/sideways-mgu/`: from `tensai011/sideways-mgu`, a copy of [Sideways](https://github.com/jaimeen77-cmyk/sideways)
  (GPL-3.0) made buildable by the Store; its `CREDITS.md` and `LICENSE` say who made what.
- Speed Cameras' `cluster_render_client.js`: unchanged from robertnisipeanu/idrive-apps (MPL-2.0, [LICENSES/MPL-2.0.txt](LICENSES/MPL-2.0.txt)).
