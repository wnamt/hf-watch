# HF·WATCH

HF ham radio dashboard, live at [hf-watch.com](https://www.hf-watch.com): DX
cluster spots, solar and geomagnetic conditions, greyline, aurora, weather and
your own contact log, on one map.

## Run it

Needs Python 3.9 or newer. There is nothing to install.

    python start.py

Then open <http://localhost:8080/>.

## Files

| File | What it is |
| --- | --- |
| `start.py` | Web server, proxy for the data sources, visitor stats |
| `index.html`, `style.css`, `app.js` | The dashboard |
| `leaflet.js`, `leaflet.css` | Leaflet 1.9.4, unmodified |
| `CHANGELOG.md` | Version history |
| `tests/` | Automated tests |

## Server settings

All are optional environment variables.

| Variable | Purpose |
| --- | --- |
| `HFW_ADMIN_KEY` | Key that unlocks Settings → Analytics. Use a long random value. Without it, analytics are off. |
| `HFW_STATS_DB` | Path of the visitor stats database. On Render, point it at a persistent disk or it is lost on every deploy. |
| `HFW_HASH_KEY` | Secret used to hash visitor IPs. If unset, one is generated and saved beside the database. |
| `HFW_STATS_SEED` | Number added to the visitor total (default 7200). |

Visitors' callsign, log and API keys stay in their own browser. The OpenWeatherMap
and QRZ keys pass through the server with each request and are not stored there.

## Changing the code

- **New static file:** add it to `STATIC` in `start.py`. Nothing else in the folder is served.
- **New external data source or image host:** add it to `PAGE_CSP` in `start.py`, or the browser will block it.
- **Text from outside the app:** wrap it in `esc()` before putting it into HTML.
- **No inline scripts** or `onclick=""` style attributes: the browser blocks them.
- **New release:** update `APP_VERSION` in `app.js` and add an entry to `CHANGELOG.md`.

## Tests

    python -m unittest discover tests

    cd tests
    npm install
    npx playwright install chromium
    npm test

The first set covers the server, the second the page in a real browser. Both use
stand-in data and need no network once installed.
