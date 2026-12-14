# Light Show by MS Performance

Made by **MS Performance**, written from scratch in 2.0.0. It plays the car's own outside lights as shows, for meets
and videos.

![Lights](lights.png)

| App | id | Version |
|---|---|---|
| Light Show | `sheyar_lightshow` | 2.0.0 |

- **Shows:** Police, Strobe, In turn, Fast L / R, Knight Rider, Heartbeat, Front / Rear, Sweep, Rear only, Aeroplane
  (new each press) and Light show. **Test lights** flashes each light in turn, so you see which ones your car flashes.
- `shows.js` holds the shows (a list of steps, the lights lit in each step); add one there and it gets a button.

## Safety
- **Private property only.** Off until you switch on *Settings → Light show*, and only while the car is parked
  (under 2 km/h; no speed read yet means nothing runs).
- At most 30 s a press, then a rest as long as the run (10-30 s).
- Every flash is the car's own light function, switched off by the car itself, so nothing stays on if the app stops.
- `lights.js` sends only three requests to the body controller: open and close its session, and switch on one light
  function for a time. Nothing else, no coding.
- Stop all (from any kit app) stops a running show at once. Nothing is sent while the car is locked and asleep.

## Build and check on a PC
```
node apps/sheyar_lightshow/lights.js     # the player, against a pretend body controller
node apps/sheyar_lightshow/shows.js      # every show: known lights, its length
python3 kit/tools/build.py --preview-only sheyar_lightshow
node kit/tools/preview.js dist/sheyar_lightshow preview/out wait=2 render
```
