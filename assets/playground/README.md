# Code map viewer assets

The viewer (`codemap.js` + `codemap.css`) is loaded by the playground page
(`playground.typ` embeds a `#codemap-app` container; the theme's
`js/playground.js` bootstraps it, the same pattern as the vendored
PhotoSwipe).

## Data files

`data/` is **git-ignored**: the binaries are produced by the export CLI in
the `grad` workspace and uploaded to the CDN instead.

Export (from `~/work/grad`):

    cargo build -p codemap-export --release
    ./target/release/codemap-export \
        ~/work/data/data-new-codes-5frag \
        ~/work/daiylabs.com/assets/playground/data/5frag \
        --name 5frag

This writes `meta.json`, `tiles.bin`, `codes.bin`, `detectors.bin`,
`labels.bin` (see `meta.json` for dims/settings).

Gzip copies are produced alongside (`gzip -k -9`), transfer sizes for the
1764x1764 / n=3,037,878 map:

| file          | raw    | gzip   |
|---------------|--------|--------|
| tiles.bin     | 12 MB  | 7.6 MB |
| codes.bin     | 50 MB  | 25 MB  |
| detectors.bin | 10 MB  | 3.6 MB |
| labels.bin    | 104 MB | 26 MB  |

## CDN upload

Upload the `.gz` variants with `Content-Encoding: gzip` metadata (or upload
the plain files and let the CDN compress). The viewer fetches plain paths
(`tiles.bin`, …) and the browser transparently decompresses, so no viewer
changes are needed either way.

While the data lives locally, `calepin compile` copies `data/` into
`_site/assets/` (the `[static] include = ["assets/**"]` rule), which keeps
local preview working. Before deploying, either keep the data in sync on the
CDN under the same path (`assets/playground/data/<name>/…`) and drop the
local copies, or change the `data-base` attribute in `playground.typ` to the
CDN URL.

## Loading stages

The viewer loads in stages and shows a progress bar:

1. `map` — meta.json
2. `tiles` — the map renders and is navigable
3. `activation` — codes texture; click activation becomes available
4. `detectors` — circles/arcs/histogram
5. `labels` — hover text

A missing optional stage degrades gracefully (e.g. no labels yet → hover
shows only the energy readout).
