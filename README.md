# Shipkeep live demo

The page at [demo.shipkeep.dev](https://demo.shipkeep.dev): a small Node.js app that [Shipkeep](https://shipkeep.dev) deploys from this repository. Its containers are the cargo of a ship: each has its real name painted on, a light goes to the one that answers each request, and a crane changes the cargo when a release replaces the one before. The rest of the page goes down the ship: the containers seen from close, the hull with the log of releases, then the water.

The server behind it is sponsored by [Enzonic](https://enzonic.com).

## What happens on a push

1. A commit reaches `main`.
2. The server fetches it and builds the image from the [`Dockerfile`](Dockerfile), without root.
3. Two new containers start and must answer `/health`.
4. Traffic moves to them, then the previous two stop.

A rollback does the last two steps with an image that is already built. Everything Shipkeep needs to know is in [`shipkeep.yml`](shipkeep.yml).

To see it, add a line to the `log` of [`release.json`](release.json), commit, and keep the page open.

## Run it

It has no dependency. With Node.js 22 or later:

```sh
npm start    # http://localhost:3000
npm test
```

| File | What it is |
| --- | --- |
| `server.js` | The server: the files of `public/`, `/health`, `/api/status` and `/api/log` |
| `public/ship.js` | The cargo: it puts the live containers on the deck, paints their names and moves them |
| `public/sea.js` | The clouds, the sea and the ship on it, in WebGL. Without it, the picture stays still |
| `public/ship/` | The pictures of the ship, at dusk and by day, and `map.js`, which says where everything is in them |
| `public/steel/` | The ribs, the frame, the dirt and the hull plates laid over the paint of each section |
| `public/demo.js`, `public/demo.css` | What the page asks the app, and its styles |
| `public/index.html` | The page |
| `release.json` | The log of releases: its last line is this one |

The type and the theme switch are those of [Shipkeep's landing page](https://github.com/shipkeepdev/shipkeep/tree/main/apps/landing).

## License

[Apache-2.0](LICENSE). Geist and Geist Mono are under the OFL-1.1, and the Tabler Icons under the MIT license: their texts are in `public/fonts`. The MinervaDesk screenshot belongs to MinervaDesk, and the Enzonic mark to Enzonic.

The ship is our own 3D model, path traced with [three.js](https://threejs.org) and [three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer) (MIT) under skies from [Poly Haven](https://polyhaven.com) (CC0).

## GitHub link

The header always links to the main Shipkeep repository. `GET /api/stars` reads its public star count
through the app, with a ten-minute cache per replica and a one-minute retry delay. No token, visitor
headers or cookies go to GitHub. The number shows from 100 stars. Below that, or without outbound access,
the button works without it.
After a visitor sends a complete successful burst, a dismissible link appears below the result.
Dismissal lasts for the tab session when storage is available. Only GitHub can record a star.
