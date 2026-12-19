# Shipkeep live demo

The page at [demo.shipkeep.dev](https://demo.shipkeep.dev): a small Node.js app that [Shipkeep](https://shipkeep.dev) deploys from this repository. It shows which containers answer your browser, live, so you can watch one release hand over to the next.

The server behind it is sponsored by [Enzonic](https://enzonic.com).

## What happens on a push

1. A commit reaches `main`.
2. The server fetches it and builds the image from the [`Dockerfile`](Dockerfile), without root.
3. Two new containers start and must answer `/health`.
4. Traffic moves to them, then the previous two stop.

A rollback does the last two steps with an image that is already built. Everything Shipkeep needs to know is in [`shipkeep.yml`](shipkeep.yml).

To see it, change `number` and `title` in [`release.json`](release.json), commit, and keep the page open.

## Run it

It has no dependency. With Node.js 22 or later:

```sh
npm start    # http://localhost:3000
npm test
```

| File | What it is |
| --- | --- |
| `server.js` | The server: the files of `public/`, `/health` and `/api/status` |
| `public/demo.js`, `public/demo.css` | The live panel |
| `public/index.html` | The page |
| `release.json` | The release the page announces |

`site.css`, the drawings and the images come from [Shipkeep's landing page](https://github.com/shipkeepdev/shipkeep/tree/main/apps/landing).

## License

[Apache-2.0](LICENSE). Geist and Geist Mono are under the OFL-1.1, and the Tabler Icons under the MIT license: their texts are in `public/fonts`. The MinervaDesk screenshot belongs to MinervaDesk.
