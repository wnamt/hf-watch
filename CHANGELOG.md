# Changelog

Versions follow [Semantic Versioning](https://semver.org).

## v0.10.0 (2026-12-22)

- New: open dashboards reload themselves within a few minutes of an update, once
  nobody has touched them for a minute and Settings is closed. They come back
  with the same view, layers and filters.

## v0.9.0 (2026-12-22)

- Fix: the greyline now moves on its own every minute, not only when the map moves.
- Fix: an invalid home grid no longer stops the page from starting. Settings
  rejects one with a message, and log contacts with a bad grid fall back to
  their callsign prefix.
- Fix: QRZ sync uses the key as typed, without reopening Settings first.
- Fix: at most 50 DX spots are shown at once, newest first. Changing the band or
  mode filter now applies right away to the spots already received.
- Fix: weather radar stays visible when zoomed in past RainViewer's last level.
- Change: analytics are private. Set `HFW_ADMIN_KEY` on the server and enter the
  same key in Settings → Analytics.
- Change: visitor countries come from Cloudflare's header when present, and
  otherwise from country.is over HTTPS instead of ip-api.com over HTTP.
- Change: DX spots are fetched over HTTPS, with HTTP as the fallback.
- New: old database rows are cleared daily (upstream health after 30 days,
  feature usage and visits after a year). The visitor total is unaffected.
- Structure: `index.html` split into `index.html`, `style.css` and `app.js`;
  this changelog moved out of the page; automated tests added.

## v0.8.2 (2026-12-22) — security release

- Fix: outside text (DX spots, HamQSL, NOAA alerts, HamDB, log files, analytics)
  is now escaped with esc() before it goes into the page.
- Fix: start.py serves only index.html, leaflet.js and leaflet.css — not
  everything in its folder. New assets must be added to STATIC there.
- New: Content-Security-Policy. New external hosts must be added to PAGE_CSP
  in start.py, and inline `on*=""` attributes no longer work.
- Fix: /track, /qrz-log and /owm validate their input, are rate limited, and
  can't be called from other websites. DX and HamQSL replies are shared
  between visitors for 25 s / 4 min.
- Fix: visitor IP hashes are keyed with a secret (HFW_HASH_KEY, or a generated
  file beside the stats DB). Existing rows are upgraded on first start.
  A copy of the DB is saved beside it first (*.before-0.8.2.bak).
- Leaflet is loaded from this server instead of unpkg.com.

## v0.8.1 (2026-09-25)

- Fix: greyline "squared off" near the poles at the equinoxes. computeTerminator()
  stepped in fixed 1° increments; Mercator longitude compression near the poles
  turned that into 40-90° jumps drawn as straight chords right where the curve
  should taper smoothly. Now steps adaptively so the drawn longitude delta stays
  capped at ~1° everywhere, poles included.
- Fix: map zoom jumped a full level per scroll/click. zoomSnap/zoomDelta set to
  0.25 on both Leaflet maps for finer zoom resolution.
- New: sub-grid squares (2°x1° Maidenhead) now draw when zoomed in — the
  '_gridLayers.squares' slot existed but was never populated.
- Fix: settings panel and sidebar bottom padding relied on a few px of
  coincidental margin to clear fixed UI chrome (dev credit, status bar) —
  replaced with a real safety margin; settings panel also gained overflow
  scroll + a sticky header since it could run off-screen on shorter displays.
- Fix: removed redundant "Updated HH:MM UTC" from the status bar (duplicated
  the header clock).
- Fix: renderVHF() looked up phenomenon key "aurora" but HamQSL's XML names it
  "vhf-aurora" — silently hid a real, available Aurora row. Added a
  band-specific → regional → seasonal fallback chain so rows no longer vanish
  just because HamQSL omitted one specific band/region combination.
- Fix: visitor total reset on every redeploy (Render's ephemeral filesystem).
  Added HFW_STATS_DB support for a persistent disk, a seeded baseline
  (STATS_SEED) so history isn't lost, and real client IP via X-Forwarded-For
  instead of the proxy's own address.
- New: Settings → Analytics — 30-day traffic trend, hour-of-day distribution,
  upstream proxy health (DX/HamQSL/OWM/QRZ), feature usage, visitor countries.
  GeoIP resolved in a background thread so a slow lookup never delays the page.

## v0.7.51 (2026-04-24)

- Fix: DX band buttons restored to correct position (between DX/filter and LOG).
  Root cause: v0.7.49 moved #dx-band-row outside #toolbar-main; the margin-left:auto
  on the refresh wrapper then pushed it to the far right of the flex row.
  Band row moved back inside #toolbar-main — scrolls inline at all sizes.
- Fix: removed now-redundant #dx-band-row second-row CSS from ≤480px block.
- Fix: mobile orientation zoom — added -webkit-text-size-adjust:100% to html.
  iOS Safari auto-adjusts font sizes when orientation changes if font-size on
  html element changes between breakpoints, causing the page to appear zoomed.

## v0.7.50 (2026-04-24)

- New: landscape mobile layout via @media (max-height:500px)
  Header: 72px→36px (single strip, hide date/local/dev warning)
  Toolbar: 52px→32px (single horizontally scrolling row, no wrap)
  Sub-bar: 46px→28px (compact inputs, hide non-essentials)
  Status bar: 30px→22px
  Total chrome: ~270px→~118px, map gains ~150px height in landscape
  Aurora: 4-panel side-by-side horizontal scroll instead of vertical stack
  Solar: 4 images in one horizontal row
  Sidebar: right-side drawer (not bottom sheet) in landscape

## v0.7.49 (2026-04-24)

- Fix: toolbar LOG/REFRESH buttons no longer wrap to second row on mobile.
  All main toolbar controls wrapped in #toolbar-main (display:contents on
  desktop; flex:0 0 100% order:1 scrollable row on ≤640px). dx-band-row
  stays as order:2 second row beneath. Single horizontal scroll, no wrap.
- Fix: solar images now fully visible and scrollable on mobile.
  Root cause: solar-img had flex:1;height:100% creating a circular size
  dependency with auto grid rows — images collapsed to near-zero. Fixed
  with concrete vw-based heights (45vw 2-col, 90vw 1-col) + align-content:start
  on the grid so rows are content-sized not stretched.

## v0.7.48 (2026-04-24)

- Fix: body uses 100dvh (dynamic viewport height) instead of 100vh so mobile
  browser chrome (address/tab bar) no longer obscures top/bottom content
- Fix: viewport meta updated to viewport-fit=cover for iOS notch/home indicator
- Fix: status bar gets padding-bottom:max(5px,env(safe-area-inset-bottom))
- Fix: Leaflet zoom +/- buttons hidden (body.panel-open) whenever settings
  overlay or mobile sidebar is open — they were showing through at z-index 1000
- Fix: Aurora/Solar views now scroll on mobile — images given natural vw-based
  height instead of flex:1 shrink, containers set overflow-y:auto

## v0.7.47 (2026-04-24)

- Perf: greyline rendering was calling map.containerPointToLatLng([0, y]) once
  per canvas row (≈1080 Leaflet API calls per frame on a 1080p display), each
  allocating 2-3 L.Point objects, causing GC pressure during every pan/zoom.
- Fix: replaced with direct Mercator inverse math (atan(sinh(n)) identity).
  Now computes all row latitudes with pure arithmetic — zero Leaflet API calls,
  zero allocations in the hot loop.
- Fix: consolidated 5 separate themeColor()/getComputedStyle() calls into 2,
  all read once before pixel work begins.

## v0.7.46 (2026-04-24)

- Fix: vhfCondClass() regex used bare /likely/ which matched inside "Unlikely"
  causing Unlikely → green instead of red. Fixed with \b word boundaries on
  all terms. Tested against all 13 possible output values — all correct.

## v0.7.45 (2026-04-24)

- VHF Conditions expanded to match HamQSL reference layout:
  Aur Lat (aurora equatorward boundary, °), Aurora, 6m EsEU, 4m EsEU,
  2m EsEU, 6m EsNA, 2m EsNA, EME Deg, Flare Prb %
- HamQSL path reads latdegree attr from aurora node for Aur Lat
- HamQSL path reads solarflareprob from XML; color-codes by risk level
- Derived path uses Kp formula for aurora lat, seasonal model per band/region
- Added vhfCondRow() and vhfTextRow() helpers for clean row construction

## v0.7.44 (2026-04-24)

- Added: Solar map view — 2×2 grid of SDO images (AIA 193/304/171, HMI white light)
  Refreshes every 15 min; manual ↻ button; same pattern as Aurora view
- Added: VHF Conditions section in solar sidebar (between HF Bands and NOAA Alerts)
  Sources HamQSL calculatedvhfconditions (Aurora NH, 6m Es NA/EU) when available;
  falls back to derived model: aurora from Kp, 6m Es from month, EME from Kp

## v0.7.43 (2026-04-24)

- Fix: boot goToGrid() was calling map.setView() even with animate=false,
  overriding the saved/default map position every reload
- goToGrid() gains moveMap param (default true); boot call passes false —
  home grid highlight and label still draw, viewport is never touched

## v0.7.42 (2026-04-24)

- Default map view changed to world overview: center [20°N, 15°E], zoom 2
  (previously defaulted to home grid at zoom 8 — too zoomed for signage use)
- Grid checkbox now unchecked by default

## v0.7.41 (2026-04-24)

- Removed: weather ⏮/⏭ frame-step buttons and all radar animation code
- Removed: _wxFrames, _wxIdx, setWxFrame(), fetchWeatherData(), _wxData
- Removed: .wx-frame-bar, .wx-now CSS classes
- Radar now shows the most recent snapshot only via loadRadarTile()

## v0.7.4 (2026-04-24)

- Removed: map auto-cycle feature (▶ AUTO button, countdown, toggleAutoScroll)
- Removed: S.autocycle state, hfw_autocycle localStorage key, settings row
- Removed: MAP_SEQ, _autoTimer, _autoTick
- Removed: weather ▶ PLAY / ⏸ PAUSE button and toggleWxPlay()
- Removed: _wxPlaying, _wxPlayTimer state vars
- Radar prev/next frame stepping retained; only animation loop removed

## v0.7.3 (2026-04-24)

- Fix: greyline sun icon removed from grid map overlay
- Fix: derived band conditions model completely rewritten
    Old model incorrectly rewarded high SFI for 80m/40m day (D-layer hurts low bands)
    Old model got 12m/10m night wrong (treated as good; almost always closed)
    Old model used hardcoded Kp=2 for derived fallback
    New model: band-specific day/night physics, live Kp fed from NOAA fetch
- Fix: renderBands now receives live Kp extracted from kpRaw in fetchAll

## v0.7.2 (2026-04-24)

- Fix: clock font corrected to Share Tech Mono (was DM Mono — not fixed-width)
- Fix: Kp bar labels now show actual Kp value (was showing positional index 0–8)
- Fix: dead #sun-readout getElementById in updateGreyline() removed
- Fix: dead ternary in dxCallToLatLon() simplified to split('/')[0]
- Fix: empty if-block in logHandleFile() removed
- Dead: _greyMap and _greyCanvas removed (were always null after greyline view removal)
- Dead: renderGreyCanvasOn() wrapper inlined into renderGridGreyCanvas()
- Dead: letter-spacing-REMOVE junk CSS property removed from .msel-btn

## v0.7.1 (2026-04-23)

- Developer credit updated: "Developed by WNAMT utilizing Claude"
- CRT scanline overlay removed for improved readability
- All text-glow (text-shadow) removed site-wide
- Clock switched to Share Tech Mono for true fixed-width digits
- Mobile: ☀ DATA fixed FAB button in bottom-right corner
- Mobile: Solar sidebar becomes bottom sheet on portrait phones
- Mobile: Band filter wraps to 3rd row on portrait mobile
- Mobile: Settings panel full-screen single-column with ✕ close button
- LOG button shows friendly toast if no log is loaded
- Lines toggle and toolbar IMPORT button removed (settings-only)
- Spot count and refresh timer hidden on mobile
- All toolbar controls merged to single scrollable row
- Map minZoom reduced to 1 for wider zoom-out range
- Theme persists correctly on page reload (applyTheme called at boot)
- All popups and markers use theme CSS variables
- Dead functions removed: dxLabelMarker, initGreyMap
- Dead CSS removed: .band-freq, .sp-saved, #grey-wrap, #grey-map, etc.
- All console.log debug statements removed
- start.py: verbose parse_spots logging reduced to errors only

## v0.6.1 (2026-04-23)

- Grid label formula fixed: normalized longitude to [-180,180) before Maidenhead calculation
- Grid label world-copy wrap fixed: labels now correct on all map copies
- QTH marker label box scales to text width (iconSize:null + display:inline-block)
- Developer credit added to bottom-right of data pane
- Under development warning added under HF·WATCH logo in header
- Map view (center + zoom) persisted to localStorage and restored on reload
- Settings close no longer zooms map to home grid
- DX diamonds both equal size (14×14px); spotter at 75% opacity, DX at 95%
- DX spot count increased to 50 rendered; server requests 100 for filter headroom
