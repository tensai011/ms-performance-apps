# Light Show by MS Performance, for iDrive 8 (and iDrive 7)

![MS Performance](ms-performance.png)

Made by **MS Performance**. A standalone MGU app that flashes the car's own outside lights, for meets and videos. It installs with
[MGU Store](https://github.com/robertnisipeanu/mgu-store) as a repo tree source.

![Lights](lights.png)
![Light music](light-music.png)

| App | id | Version |
|---|---|---|
| Light Show | `sheyar_lightshow` | 1.1.0 |

- **Lights**: Police, Strobe, In turn, Slow hazard, a 15 s Light show, Aeroplane, Stealth (LED headlights dark while
  parked: FLM01 / FLE, and since 1.1.0 FLM02 as on a G20, experimental), Test lights and Find hazards.
- **Light music**: six 16-step shows over every outside light plus hazards, played to a tempo (BPM or tap along).
  Fill one from the built-in effects or draw your own. Saved on the head unit.

## Safety
- **Private property only.** Off until you switch on *Settings → Light show*, and only while the car is parked
  (speed under 1 km/h; no speed read yet means nothing runs).
- At most 30 s a press, then a rest, and at most 2 minutes of flashing in any 10 (both adjustable in Settings).
- Every flash is the car's own light function, switched off by the car itself, so nothing stays on if the app stops.
- Every diagnostic request goes through `qm_guard.js`: reading services plus exactly the light writes listed in
  `qm_lights.js` (`LIGHT_WRITES`). No coding, flashing or memory writes.
- Stop all (from any kit app) stops a running show at once.
- Nothing is sent while the car is locked and asleep (the kit's sleep guard).

## Stealth on FLM02 headlights (1.1.0, experimental)
FLM02 units (G20 and similar) take one channel a request and give it back by themselves after the time asked. Stealth
darkens only the channels lit at the start, asks 20 s a write and renews before that runs out; a unit that refuses 20 s
gets 2 s writes renewed all the time (it may flicker). On Stop, Stop all, leaving park or the time limit, each channel is
written back to its own level for 1 s and the session is left, so the headlights are the car's again. Not yet tried on a
car. Self-check without a car: `node tests/stealth_flm2.js`.

## Install (car)
1. The car needs root access and MGU Store installed.
2. In the Store: **Settings → Add source** → enter `tensai011/mgu-lightshow`, follow `main` (the repository is
   private: the Store needs a GitHub token for it, or make the repository public).
3. Install **Light Show**, restart the
   head unit when asked.

The head unit builds the app itself (`mgu-repo.json` → `kit/tools/build.py`) with the oap-sdk taken from a donor app
already on the car. No BMW SDK or firmware file is in this repository.

## Build and preview on a PC
Python 3 and Node.js, no car needed:
```
python3 kit/tools/build.py --preview-only sheyar_lightshow
node kit/tools/preview.js dist/sheyar_lightshow preview/out wait=3 render --set lightsEnable=true
node kit/tools/preview.js dist/sheyar_lightshow preview/out wait=2 BTN_PAGE wait=1 render
```

## Where the code comes from
- `apps/sheyar_lightshow/main.js`, `app.json`, `icon.png`: new, by MS Performance: the app shell (two pages, parked check, Stop all).
- `qm_lights.js`, `qm_music.js`, `qm_guard.js`: copied unchanged from Queensland Motorsport's `apps/qm_motorsport`
  ([qm-apps](https://github.com/schnimo/qm-apps), MIT).
- `strobe.js`, `lamps.js`, `presets.js`: the MGU App Kit's Ambient config strobe, as vendored by qm-apps (MIT). Light
  sequences from Exterior Lights by Paget96 and Light Show by NamelsMissing (MIT).
- `kit/`: the MGU App Kit (cauliflowermossgrape/idrive7-apps, MIT, see `kit/LICENSE`, `kit/UPSTREAM.md`), copied
  unchanged from qm-apps.

MIT licence, see `LICENSE`. The MS Performance name and logo (`icon.png`, `docs/ms-performance.png`) are not covered by it. Not made or endorsed by BMW. Use at your own risk.
