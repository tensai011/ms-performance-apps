# Sideways for the MGU Store (iDrive 7 and iDrive 8)

A ready-to-install copy of [Sideways](https://github.com/jaimeen77-cmyk/sideways), the drift analyser
(GPL-3.0, see LICENSE and CREDITS.md), set up so the MGU Store can build and install it on the car.

## Install

1. In the MGU Store: **Settings → Add source**, type this repository (`owner/repo`) and follow `main`.
2. Install **Sideways**, then restart the head unit when the Store asks (iDrive 8 needs the restart).
3. Sideways draws with the Store's **Renderer** (mgu-render). It comes with the Store; if Sideways says
   "Sideways needs mgu-render", install Renderer from the Store and restart.

## What was changed from the original repository

The original repository holds only Sideways' source code. The Store could not turn it into a working app:

- there was no `mgu-repo.json`, so the Store had no instructions for building the app;
- the app needs the idrive7-apps app kit (`kit/`), which was not in the repository;
- the app's main file needs `sideways_core.js`, which only exists after running the project's own build
  (`tools/make_kit_app.sh`), and that file was never committed.

This copy has all three: `apps/sideways/` is the output of Sideways' `tools/make_kit_app.sh` at its
version 0.6.6, `kit/` is the app kit from [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps)
(MIT, see `kit/LICENSE`), and `mgu-repo.json` tells the Store how to build it, for iDrive 7 and 8.
One small addition: `kit/tools/build.py` passes the app's `"internet": true` on to the Store, so the
leaderboard can reach the internet through the Store's uplink.
