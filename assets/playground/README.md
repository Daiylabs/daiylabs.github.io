# Code map viewer assets

The viewer (`codemap.js` + `codemap.css`) is loaded by the playground applet
pages (each page embeds a `#codemap-app` container; the theme's
`js/playground.js` bootstraps it, the same pattern as the vendored
PhotoSwipe). Until the user clicks *Open interactive map*, the widget shows
the static map thumbnail (`thumbs/<name>.jpg`, rendered from the exported
`tiles.bin` by `scripts/render-codemap-thumb.py`); the data files are then
fetched from the CDN.

Every applet page passes its own data location and thumbnail on the
container: `data-base` is the CDN directory (required) and `data-thumbnail`
is the intro image. `playground.typ` is the catalogue that links the applet
pages.

## Applets

| page                        | CDN directory       | thumbnail                  |
|-----------------------------|---------------------|----------------------------|
| `playground/morph-ru/`      | `playground/morph-ru/` | `thumbs/morph-ru.jpg`   |
| `playground/morph-en/`      | `playground/morph-en/` | `thumbs/morph-en.jpg`   |
| `playground/pharma-ru/`     | `playground/pharma-ru/` | `thumbs/pharma-ru.jpg` |

## CDN layout

Data lives at `https://media.daiylabs.com/playground/<name>/`:

| file            | raw    | gzip   |
|-----------------|--------|--------|
| meta.json       | –      | –      |
| tiles.bin       | 12 MB  | 7.6 MB |
| codes.bin       | 50 MB  | 25 MB  |
| detectors.bin   | 10 MB  | 3.6 MB |
| labels.bin      | 104 MB | 26 MB  |
| tokens.txt      | 15 MB  | 4 MB   |
| alphabet.bin    | 122 KB | 85 KB  |

(the sizes are the morph-ru export; pharma-ru is much smaller, ~8 MB raw)

`tokens.txt` is the token statistics ("token weight energy" lines, the same
format `ModelState::load_trie` reads) used by the word query: the browser
tokenizes the input word against it. `alphabet.bin` is the exported
`(char, position) -> colored code` alphabet in a compact format parsed by
`encoder.js`.

`meta.json` carries the uncompressed sizes (`sizes`) used as the progress
bar total: the CDN serves the pre-compressed `.gz` variants, so
`Content-Length` is the compressed size, not what the browser decompresses.

## Exporting a new dataset

From the `grad` workspace:

    cargo build -p codemap-export --release
    ./target/release/codemap-export \
        ~/work/data/<model-dir> \
        ~/work/daiylabs.com/assets/playground/data/<name> \
        --name <name>
    cd ~/work/daiylabs.com/assets/playground/data/<name>
    gzip -k -9 *.bin *.txt

Render the catalogue thumbnail (exactly what the viewer renders) and upload:

    python3 scripts/render-codemap-thumb.py \
        assets/playground/data/<name>/tiles.bin \
        assets/playground/thumbs/<name>.jpg --size 1200

## Uploading to the CDN

Only the `.gz` variants and `meta.json` are served. The `.bin` files stay
local for testing. See `docs/media-share.md` for the full runbook.

    rsync -rtv --no-owner --no-group \
      --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r \
      ./*.gz ./meta.json \
      root@5.222.11.226:/data/media/playground/<name>/

nginx on `site-hel1-1` serves them with:

- `gzip_static on` — a request for `tiles.bin` transparently serves
  `tiles.bin.gz` (note: `try_files` in this location would defeat it, since
  it checks the uncompressed name and 404s first);
- `gzip_static` only serves the `.gz` variant when the request carries
  `Accept-Encoding: gzip`. Browsers always send it, but plain `curl` does
  not: `curl -sI .../tiles.bin` returns `404` even though the applet works
  fine. Pass `-H 'Accept-Encoding: gzip'` (or `--compressed`) when checking
  the data files from the command line; `meta.json` is served unconditionally
  because only the `.gz` files are uploaded.
- `Access-Control-Allow-Origin *` — the page on `daiylabs.com` fetches
  cross-origin; media elements such as `<audio>` do not need this, `fetch()`
  does;
- `Cache-Control: public, max-age=31536000, immutable` for `/playground/`.

## Data files vs the repository

`data/` is **git-ignored**. While working locally, `calepin compile` copies
`data/` into `_site/assets/` (the `[static] include = ["assets/**"]` rule),
which keeps local preview working, but the committed pages point at the CDN
(`data-base` on each `#codemap-app` container).

## Loading stages

The viewer loads in stages and shows a progress bar:

1. `map` — meta.json
2. `tiles` — the map renders and is navigable
3. `activation` — codes texture; click activation becomes available
4. `detectors` — circles/arcs/histogram
5. `labels` — hover text
6. `tokens` — alphabet and token statistics; word activation becomes
   available (the word panel queries are disabled until it completes)

A missing optional stage degrades gracefully (e.g. no labels yet → hover
shows only the energy readout; no tokens yet → the word panel ignores
queries).

## Cache versioning

Because responses are immutable, publish new data under a new directory
(`<name>-v2`) and update `data-base` on the applet's page.
