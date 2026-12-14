# Vendored MGU App Kit

Copy of `kit/` from https://github.com/cauliflowermossgrape/idrive7-apps (MIT, see LICENSE here) at commit
`0a06fd85908dbe6139d96ba1b423d171d119ce77`, the files the apps here need.

One local change, by MS Performance:

- tools/build.py: app.json "internet": true becomes package.json "mguInternet": true (the MGU Store then gives the
  app the uplink's internet; Speed Cameras downloads its camera list with it).
