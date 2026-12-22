# Shipkeep live demo

The page at [demo.shipkeep.dev](https://demo.shipkeep.dev): a small Node.js app that [Shipkeep](https://shipkeep.dev) deploys from this repository. It draws them as the cargo of a ship: a light goes to the container that answers each request, and a crane changes the cargo when a release replaces the one before.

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
| `public/ship.js` | The drawing |
| `public/demo.js`, `public/demo.css` | What the page asks the app, and its styles |
| `public/index.html` | The page |
| `release.json` | The log of releases: its last line is this one |

The colours, the type and the theme are those of [Shipkeep's landing page](https://github.com/shipkeepdev/shipkeep/tree/main/apps/landing).

## License

[Apache-2.0](LICENSE). Geist and Geist Mono are under the OFL-1.1, and the Tabler Icons under the MIT license: their texts are in `public/fonts`. The MinervaDesk screenshot belongs to MinervaDesk.
