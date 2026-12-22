#!/usr/bin/env python3
"""
HF·WATCH — start.py
Serves index.html + proxies DX cluster data.
Usage:  python start.py
Open:   http://localhost:8080/
"""

import os, re, sys, ssl, hmac, json, time, hashlib, secrets, sqlite3, threading
import ipaddress, math, urllib.request, urllib.parse
from collections import deque
from contextlib import contextmanager
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

os.chdir(os.path.dirname(os.path.abspath(__file__)))

PORT = 8080

# ── Visitor stats database ────────────────────────────────────────────────────
# Point DB_PATH at a Render Persistent Disk mount path for cross-deploy
# persistence, e.g. '/data/hfwatch-stats.db'. Defaults to the app directory,
# which persists across restarts but resets on redeploys.
DB_PATH = os.environ.get('HFW_STATS_DB', os.path.join(os.getcwd(), 'hfwatch-stats.db'))

# Owner's key for /analytics (Settings → Analytics). Without one, nobody can read them.
ADMIN_KEY = os.environ.get('HFW_ADMIN_KEY', '').strip()

# Historical total from before HFW_STATS_DB pointed at persistent storage —
# added on top of the live DB count so the counter doesn't look like it
# collapsed. Safe to leave in place permanently: once DB_PATH is durable this
# is just a fixed baseline the real count keeps growing from.
STATS_SEED = int(os.environ.get('HFW_STATS_SEED', '7200'))

# ── Visitor hash key ──────────────────────────────────────────────────────────
# A plain hash of an IPv4 address can be reversed by trying all 4 billion of
# them, so visitor hashes are keyed with a secret. Set HFW_HASH_KEY, or let one
# be generated next to the stats DB. It must stay the same across restarts for
# returning visitors to be recognised.
_hash_key = b''

def _load_hash_key() -> bytes:
    env = os.environ.get('HFW_HASH_KEY', '')
    if env:
        return env.encode('utf-8')
    path = DB_PATH + '.key'
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        with open(path, 'rb') as f:
            key = f.read().strip()
        if not key:
            raise RuntimeError(f'{path} is empty; delete it to generate a new key')
        return key
    key = secrets.token_hex(32).encode('ascii')
    with os.fdopen(fd, 'wb') as f:
        f.write(key)
    return key

def _keyed(legacy_hash: str) -> str:
    return hmac.new(_hash_key, legacy_hash.encode('utf-8'), hashlib.sha256).hexdigest()[:20]

def hash_ip(ip: str) -> str:
    # Keyed over the pre-0.8.2 hash, so old rows can be upgraded in place
    # (see init_db) and still match the same visitor.
    return _keyed(hashlib.sha256(ip.encode('utf-8')).hexdigest()[:20])

@contextmanager
def _db():
    """A DB connection in WAL mode for safe concurrent access. Commits on
    success, rolls back on error, and always closes."""
    conn = sqlite3.connect(DB_PATH, timeout=10)
    try:
        conn.execute('PRAGMA journal_mode=WAL')
        with conn:
            yield conn
    finally:
        conn.close()

def init_db():
    global _hash_key
    _hash_key = _load_hash_key()
    with _db() as db:
        db.execute('''CREATE TABLE IF NOT EXISTS visits (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            ip_hash  TEXT    NOT NULL,
            ts       INTEGER NOT NULL,
            country  TEXT
        )''')
        db.execute('CREATE INDEX IF NOT EXISTS idx_visits_ts ON visits(ts)')
        # Migrate DBs created before the country column existed.
        cols = [r[1] for r in db.execute('PRAGMA table_info(visits)')]
        if 'country' not in cols:
            db.execute('ALTER TABLE visits ADD COLUMN country TEXT')

        db.execute('''CREATE TABLE IF NOT EXISTS proxy_calls (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            endpoint TEXT    NOT NULL,
            ok       INTEGER NOT NULL,
            ts       INTEGER NOT NULL
        )''')
        db.execute('CREATE INDEX IF NOT EXISTS idx_proxy_ts ON proxy_calls(ts)')

        db.execute('''CREATE TABLE IF NOT EXISTS feature_events (
            id       INTEGER PRIMARY KEY AUTOINCREMENT,
            event    TEXT    NOT NULL,
            detail   TEXT,
            ts       INTEGER NOT NULL
        )''')
        db.execute('CREATE INDEX IF NOT EXISTS idx_feature_ts ON feature_events(ts)')

        # Running totals that outlive the rows they were counted from.
        db.execute('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL)')

    _upgrade_ip_hashes()
    prune_db()
    safe_print(f'  DB    stats → {DB_PATH}')

def _upgrade_ip_hashes():
    """One-time upgrade: replace the old unkeyed IP hashes with keyed ones,
    after saving a copy of the database next to it. If the copy can't be made
    nothing is changed, and the next start tries again."""
    with _db() as db:
        if db.execute('PRAGMA user_version').fetchone()[0] >= 1:
            return
        if db.execute('SELECT 1 FROM visits LIMIT 1').fetchone():
            backup, partial = DB_PATH + '.before-0.8.2.bak', DB_PATH + '.bak.tmp'
            try:
                if not os.path.exists(backup):
                    dst = sqlite3.connect(partial)
                    try:
                        db.backup(dst)
                    finally:
                        dst.close()
                    os.chmod(partial, 0o600)
                    os.replace(partial, backup)
            except (OSError, sqlite3.Error) as e:
                safe_print(f'  DB ✗  backup failed, IP hashes not upgraded: {e}')
                return
            safe_print(f'  DB    backup → {backup}')
        # user_version is set in the same transaction, so it can't run twice.
        db.create_function('keyed', 1, _keyed, deterministic=True)
        db.execute('BEGIN IMMEDIATE')
        if db.execute('PRAGMA user_version').fetchone()[0] < 1:
            db.execute('UPDATE visits SET ip_hash = keyed(ip_hash)')
            db.execute('PRAGMA user_version = 1')
        db.commit()

# ── Clearing out old rows ─────────────────────────────────────────────────────
KEEP_DAYS   = {'proxy_calls': 30, 'feature_events': 365, 'visits': 365}
BACKUP_DAYS = 30

def prune_db():
    """Delete old rows. Deleted visits are added to a running total first, so
    the visitor counter never goes down."""
    now = int(time.time())
    try:
        with _db() as db:
            db.execute('BEGIN IMMEDIATE')
            for table, days in KEEP_DAYS.items():
                gone = db.execute(f'DELETE FROM {table} WHERE ts < ?', (now - days*86400,)).rowcount
                if table == 'visits' and gone:
                    db.execute("INSERT INTO meta VALUES ('archived_visits', ?) "
                               'ON CONFLICT(key) DO UPDATE SET value = value + excluded.value', (gone,))
    except Exception as e:
        safe_print(f'  DB ✗  prune_db: {e}')
    # The pre-upgrade copy still holds reversible IP hashes: don't keep it forever.
    backup = DB_PATH + '.before-0.8.2.bak'
    try:
        if os.path.getmtime(backup) < now - BACKUP_DAYS*86400:
            os.remove(backup)
    except FileNotFoundError:
        pass
    except OSError as e:
        safe_print(f'  DB ✗  removing old backup: {e}')

def _prune_daily():
    while True:
        time.sleep(86400)
        prune_db()

# ── GeoIP (best-effort, country-level only) ───────────────────────────────────
# Cached by ip_hash (not the raw IP) so a returning visitor costs one lookup
# per day, not one per page load. The raw IP only ever exists in memory for
# the duration of the outbound lookup request — it's never written to disk.
# No lookup is needed when Cloudflare already says the country (_client_country).
_geoip_cache = {}   # ip_hash -> (country_code_or_None, looked_up_at)
_GEOIP_TTL   = 86400

def _is_private_ip(ip: str) -> bool:
    try:
        return not ipaddress.ip_address(ip).is_global
    except ValueError:
        return True

def geoip_lookup(ip: str, ip_hash: str):
    """Return a 2-letter country code for ip, or None if it can't be resolved."""
    if _is_private_ip(ip):
        return None
    cached = _geoip_cache.get(ip_hash)
    if cached and time.time() - cached[1] < _GEOIP_TTL:
        return cached[0]
    cc = None
    try:
        req = urllib.request.Request(
            f'https://api.country.is/{urllib.parse.quote(ip)}',
            headers={'User-Agent': 'HF-WATCH/2.0'}
        )
        with urllib.request.urlopen(req, context=ssl_ctx, timeout=4) as r:
            cc = json.loads(r.read(4096)).get('country') or None
    except Exception as e:
        safe_print(f'  GeoIP ✗  {e}')
    if len(_geoip_cache) > 10000:
        _geoip_cache.clear()
    _geoip_cache[ip_hash] = (cc, time.time())
    return cc

def record_visit(ip: str, country=None):
    """Log a page load. IP is hashed with a secret key — never stored in plain text.
    The country lookup is resolved in a background thread and back-filled
    afterward, so a slow or unreachable geoip service never delays the
    response — record_visit itself only ever does one fast local insert."""
    ip_hash = hash_ip(ip)
    ts      = int(time.time())
    try:
        with _db() as db:
            cur = db.execute('INSERT INTO visits (ip_hash, ts, country) VALUES (?,?,?)', (ip_hash, ts, country))
            db.commit()
            row_id = cur.lastrowid
    except Exception as e:
        safe_print(f'  DB ✗  record_visit: {e}')
        return
    if country:
        return
    threading.Thread(target=_backfill_visit_country, args=(ip, ip_hash, row_id), daemon=True).start()

def _backfill_visit_country(ip: str, ip_hash: str, row_id: int):
    country = geoip_lookup(ip, ip_hash)
    if not country:
        return
    try:
        with _db() as db:
            db.execute('UPDATE visits SET country=? WHERE id=?', (country, row_id))
            db.commit()
    except Exception as e:
        safe_print(f'  DB ✗  _backfill_visit_country: {e}')

def record_proxy_call(endpoint: str, ok: bool):
    """Track each upstream fetch (DX cluster, HamQSL, OWM, QRZ) so failures
    of an external source show up instead of silently degrading the display."""
    try:
        with _db() as db:
            db.execute('INSERT INTO proxy_calls (endpoint, ok, ts) VALUES (?,?,?)',
                       (endpoint, 1 if ok else 0, int(time.time())))
            db.commit()
    except Exception as e:
        safe_print(f'  DB ✗  record_proxy_call: {e}')

def record_feature_event(event: str, detail: str = ''):
    """Log a client-reported UI interaction (map view opened, band filter
    toggled, callsign looked up, ...) — see POST /track."""
    try:
        with _db() as db:
            db.execute('INSERT INTO feature_events (event, detail, ts) VALUES (?,?,?)',
                       ((event or '')[:40], (detail or '')[:80], int(time.time())))
            db.commit()
    except Exception as e:
        safe_print(f'  DB ✗  record_feature_event: {e}')

def get_stats() -> dict:
    """Return active unique visitors (last hour) and total all-time page loads."""
    now      = int(time.time())
    hour_ago = now - 3600
    try:
        with _db() as db:
            active = db.execute(
                'SELECT COUNT(DISTINCT ip_hash) FROM visits WHERE ts >= ?', (hour_ago,)
            ).fetchone()[0]
            total = db.execute(
                'SELECT (SELECT COUNT(*) FROM visits) + '
                "COALESCE((SELECT value FROM meta WHERE key='archived_visits'), 0)"
            ).fetchone()[0] + STATS_SEED
        return {'active': active, 'total': total}
    except Exception as e:
        safe_print(f'  DB ✗  get_stats: {e}')
        return {'active': 0, 'total': 0, 'error': 'Stats unavailable'}

def get_analytics() -> dict:
    """Fuller breakdown for the Settings → Analytics panel: 30-day traffic
    trend, hour-of-day distribution, upstream proxy health, top
    client-reported feature events, and top visitor countries."""
    since30 = int(time.time()) - 30*86400
    try:
        with _db() as db:
            daily_rows = db.execute(
                "SELECT date(ts,'unixepoch') d, COUNT(*) c FROM visits WHERE ts>=? GROUP BY d ORDER BY d",
                (since30,)
            ).fetchall()

            hourly = [0]*24
            for h, c in db.execute(
                "SELECT CAST(strftime('%H',ts,'unixepoch') AS INTEGER) h, COUNT(*) c FROM visits GROUP BY h"
            ).fetchall():
                if h is not None:
                    hourly[int(h)] = c

            proxies = {}
            for endpoint, ok, cnt, last_ts in db.execute(
                'SELECT endpoint, ok, COUNT(*), MAX(ts) FROM proxy_calls GROUP BY endpoint, ok'
            ).fetchall():
                p = proxies.setdefault(endpoint, {'ok': 0, 'fail': 0, 'last_ok': None, 'last_fail': None})
                if ok: p['ok'] = cnt;   p['last_ok']   = last_ts
                else:  p['fail'] = cnt; p['last_fail'] = last_ts

            features = db.execute(
                "SELECT event, COALESCE(detail,'') d, COUNT(*) c FROM feature_events "
                'GROUP BY event, d ORDER BY c DESC LIMIT 15'
            ).fetchall()

            countries = db.execute(
                "SELECT country, COUNT(DISTINCT ip_hash) c FROM visits "
                "WHERE country IS NOT NULL AND country<>'' GROUP BY country ORDER BY c DESC LIMIT 10"
            ).fetchall()

        return {
            'daily':     [{'date': d, 'count': c} for d, c in daily_rows],
            'hourly':    hourly,
            'proxies':   proxies,
            'features':  [{'event': e, 'detail': d, 'count': c} for e, d, c in features],
            'countries': [{'country': cc, 'count': c} for cc, c in countries],
        }
    except Exception as e:
        safe_print(f'  DB ✗  get_analytics: {e}')
        return {'error': 'Analytics unavailable'}

ssl_ctx = ssl.create_default_context()

def safe_print(msg):
    """Print with ASCII fallback so Windows console never crashes."""
    try:
        print(msg)
    except Exception:
        print(msg.encode('ascii', errors='replace').decode('ascii'))

MAX_UPSTREAM = 20 * 1024 * 1024   # refuse absurdly large upstream replies

def fetch_url(url, timeout=12, data=None, headers=None):
    """GET (or POST, when data is given) an upstream URL → (content_type, body)."""
    req = urllib.request.Request(url, data=data, headers={
        'User-Agent': 'Mozilla/5.0 HF-WATCH/2.0',
        'Accept': 'application/json, text/plain, */*',
        **(headers or {}),
    })
    ctx = ssl_ctx if url.startswith('https') else None
    with urllib.request.urlopen(req, context=ctx, timeout=timeout) as r:
        body = r.read(MAX_UPSTREAM + 1)
        if len(body) > MAX_UPSTREAM:
            raise ValueError('upstream reply too large')
        return r.headers.get('Content-Type', ''), body

# ── Abuse limits ──────────────────────────────────────────────────────────────
class RateLimiter:
    """Sliding one-minute window per key. In memory, so it resets on restart."""
    MAX_KEYS = 20000

    def __init__(self):
        self._hits, self._lock = {}, threading.Lock()

    def allow(self, key, limit: int) -> bool:
        now = time.monotonic()
        with self._lock:
            if len(self._hits) > self.MAX_KEYS:
                self._hits = {k: q for k, q in self._hits.items() if q and q[-1] > now - 60}
                if len(self._hits) > self.MAX_KEYS:
                    self._hits.clear()
            q = self._hits.setdefault(key, deque())
            while q and q[0] <= now - 60:
                q.popleft()
            if len(q) >= limit:
                return False
            q.append(now)
            return True

_limiter = RateLimiter()

# Requests per minute: (per visitor, everyone together). The shared cap still
# holds if someone sends a different fake address with every request.
LIMITS = {
    'visit': (30,   600),
    'track': (60,   1200),
    'qrz':   (60,   300),
    'owm':   (1000, 6000),
    'admin': (10,   100),    # wrong keys only
}

class CachedFetch:
    """Share one upstream result between all visitors for ttl seconds, so page
    traffic can't be turned into a flood against the upstream service."""
    FAIL_TTL = 10

    def __init__(self, fn, ttl):
        self._fn, self._ttl = fn, ttl
        self._lock, self._value, self._expires = threading.Lock(), None, 0.0

    def get(self):
        with self._lock:
            if time.monotonic() >= self._expires:
                ok, self._value = self._fn()
                self._expires = time.monotonic() + (self._ttl if ok else self.FAIL_TTL)
            return self._value

def parse_spots(data: bytes) -> list:
    try:
        obj = json.loads(data)
    except Exception as e:
        safe_print(f'  DX ✗  JSON parse failed: {e}')
        return []

    spots_raw = obj.get('s', {})
    ci        = obj.get('ci', {})

    if not isinstance(spots_raw, dict) or not spots_raw:
        return []

    # Newest first: spot ids count up, and the page keeps the first ones it gets
    ordered = sorted(spots_raw.items(), key=lambda kv: int(kv[0]) if kv[0].isdecimal() else 0, reverse=True)

    spots = []
    for spot_id, arr in ordered:
        try:
            if not isinstance(arr, list) or len(arr) < 3:
                continue
            dx      = str(arr[0]).strip()
            freq    = str(arr[1])
            de      = str(arr[2]).strip()
            comment = str(arr[3]).strip() if len(arr) > 3 else ''
            time_   = str(arr[4]).strip() if len(arr) > 4 else ''

            if not de or not dx:
                continue

            spot = {
                'de': de, 'dx': dx, 'freq': freq,
                'band': '', 'comment': comment,
                'mode': '', 'time': time_,
            }

            de_info = ci.get(de, [])
            dx_info = ci.get(dx, [])
            for who, info in (('de', de_info), ('dx', dx_info)):
                if len(info) < 8:
                    continue
                try:
                    lat, lon = float(info[6]), float(info[7])
                except (ValueError, TypeError):
                    continue
                # NaN/Infinity isn't valid JSON — the browser would reject the lot
                if math.isfinite(lat) and math.isfinite(lon):
                    spot[f'{who}_lat'], spot[f'{who}_lon'] = lat, lon

            spots.append(spot)
        except Exception:
            continue

    return spots

DX_URLS = ('https://www.dxwatch.com/dxsd1/s.php?c=100',
           'http://www.dxwatch.com/dxsd1/s.php?c=100')
_https_retry_at = 0.0   # after an HTTPS failure, go straight to HTTP until then

def load_spots():
    """→ (ok, spots list or {'error': ...}) from the DX cluster. Uses HTTPS, and
    plain HTTP only when that doesn't work."""
    global _https_retry_at
    for url in DX_URLS:
        secure = url.startswith('https')
        if secure and time.monotonic() < _https_retry_at:
            continue
        try:
            _, data = fetch_url(url, timeout=8)
            spots = parse_spots(data)
            if spots:
                safe_print(f'  DX ✓  {len(spots)} spots ({url.split(":")[0]})')
                record_proxy_call('dx', True)
                return True, spots
            safe_print(f'  DX ✗  0 spots parsed from {len(data)}b')
        except Exception as e:
            safe_print(f'  DX ✗  {type(e).__name__}: {e}')
        if secure:
            _https_retry_at = time.monotonic() + 3600
    record_proxy_call('dx', False)
    return False, {'error': 'DX cluster unavailable'}

def load_hamqsl():
    """→ (ok, solar XML bytes or None)."""
    try:
        _, data = fetch_url('https://www.hamqsl.com/solarxml.php',
                            headers={'User-Agent': 'HF-WATCH/2.0', 'Accept': 'text/xml, */*'})
        record_proxy_call('hamqsl', True)
        return True, data
    except Exception as e:
        safe_print(f'  HamQSL proxy error: {e}')
        record_proxy_call('hamqsl', False)
        return False, None

# Shorter than the client's minimum refresh (30 s for DX, 5 min for solar).
_spots  = CachedFetch(load_spots,  25)
_hamqsl = CachedFetch(load_hamqsl, 240)

# ── Static files ──────────────────────────────────────────────────────────────
# Only these are ever served. Everything else in this folder (source, .git, the
# stats DB) stays private. Add new assets here explicitly.
STATIC = {
    '/':              ('index.html',  'text/html; charset=utf-8'),
    '/index.html':    ('index.html',  'text/html; charset=utf-8'),
    '/hf-watch.html': ('index.html',  'text/html; charset=utf-8'),
    '/app.js':        ('app.js',      'text/javascript; charset=utf-8'),
    '/style.css':     ('style.css',   'text/css; charset=utf-8'),
    '/leaflet.js':    ('leaflet.js',  'text/javascript; charset=utf-8'),
    '/leaflet.css':   ('leaflet.css', 'text/css; charset=utf-8'),
}

def _site_version() -> str:
    h = hashlib.sha256()
    for name in sorted({name for name, _ in STATIC.values()}):
        with open(name, 'rb') as f:
            h.update(f.read())
    return h.hexdigest()[:16]

# Changes whenever the page's files do. Sent with /stats, so that open
# dashboards notice an update and reload themselves.
SITE_VERSION = _site_version()

# Content-Security-Policy for the page: the second line of defence if some
# untrusted text ever reaches innerHTML unescaped. Scripts only run from this
# server's own files, so inline <script> and on*="" attributes don't run.
# A new external data source or image host must be added here.
PAGE_CSP = '; '.join((
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data: https://server.arcgisonline.com https://tile.openstreetmap.org "
    'https://*.rainviewer.com https://services.swpc.noaa.gov https://sdo.gsfc.nasa.gov',
    "connect-src 'self' https://services.swpc.noaa.gov https://api.hamdb.org https://api.rainviewer.com",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self'",
))
DATA_CSP = "default-src 'none'; frame-ancestors 'none'"

# ── Request validation ────────────────────────────────────────────────────────
MAX_BODY    = 4096
OWM_PATH    = re.compile(r'/owm/((?:clouds|wind|temp|precipitation)_new/\d{1,2}/\d{1,8}/\d{1,8}\.png)'
                         r'\?appid=([A-Za-z0-9]{1,64})')
QRZ_KEY     = re.compile(r'[A-Za-z0-9-]{1,64}')
QRZ_OPTIONS = re.compile(r'MAX:\d{1,4},AFTERLOGID:\d{1,20}')

# Everything app.js reports through track(). /track is open to anyone, so
# only these exact values are stored.
TRACK_EVENTS = {
    'view':            {'grid', 'aurora', 'solar', 'weather'},
    'band_filter':     {'160', '80', '60', '40', '30', '20', '17', '15', '12', '10', '6'},
    'callsign_lookup': {''},
}

class Handler(BaseHTTPRequestHandler):
    server_version = 'hf-watch'
    sys_version    = ''
    timeout        = 30    # drop connections that stall mid-request

    def _client_ip(self):
        """The visitor's address. Behind Render the socket address is only the
        proxy. CF-Connecting-IP comes first because Cloudflare overwrites it,
        while a visitor can put their own value at the front of
        X-Forwarded-For. Neither can be trusted when running without a proxy,
        so use this for stats and rate limits only, never for access control."""
        for value in (self.headers.get('CF-Connecting-IP', ''),
                      self.headers.get('X-Forwarded-For', '').split(',')[0]):
            try:
                return str(ipaddress.ip_address(value.strip()))
            except ValueError:
                continue
        return self.client_address[0]

    def _client_country(self):
        """Country code from Cloudflare, when it sends one (XX = unknown, T1 = Tor)."""
        cc = self.headers.get('CF-IPCountry', '')
        return cc if re.fullmatch(r'[A-Z]{2}', cc) and cc != 'XX' else None

    def _allow(self, bucket):
        each, everyone = LIMITS[bucket]
        return _limiter.allow((bucket, self._client_ip()), each) and \
               _limiter.allow((bucket, None), everyone)

    # ── Routing ──
    def do_GET(self):
        path = self.path.split('?')[0]
        if path == '/spots':
            self._serve_dx()
        elif path.startswith('/owm/'):
            self._proxy_owm()
        elif path == '/hamqsl':
            self._proxy_hamqsl()
        elif path == '/stats':
            self._json_response({**get_stats(), 'version': SITE_VERSION})
        elif path == '/analytics':
            self._serve_analytics()
        else:
            self._serve_static(path)

    def do_HEAD(self):
        self._serve_static(self.path.split('?')[0])

    def do_POST(self):
        if self.path == '/qrz-log':
            self._proxy_qrz_log()
        elif self.path == '/track':
            self._track_event()
        else:
            self._json_response({'error': 'Not found'}, 404)

    # ── Responses ──
    def _send(self, status, ctype, body, cache='no-store', csp=DATA_CSP, extra=()):
        self.send_response(status)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', cache)
        self.send_header('Content-Security-Policy', csp)
        self.send_header('X-Content-Type-Options', 'nosniff')
        # Not no-referrer: OpenStreetMap's tile servers require a Referer.
        self.send_header('Referrer-Policy', 'strict-origin-when-cross-origin')
        for name, value in extra:
            self.send_header(name, value)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def _json_response(self, obj, status=200):
        self._send(status, 'application/json', json.dumps(obj).encode('utf-8'))

    def _read_json(self):
        """Parse a small JSON object body, or answer with an error and return
        None. Requiring the JSON content type also stops other websites from
        posting here through a visitor's browser."""
        if self.headers.get_content_type() != 'application/json':
            self._json_response({'error': 'Expected application/json'}, 415)
            return None
        length = self.headers.get('Content-Length', '')
        if not re.fullmatch(r'[0-9]{1,9}', length) or int(length) > MAX_BODY:
            self._json_response({'error': 'Bad request size'}, 413)
            return None
        try:
            body = json.loads(self.rfile.read(int(length)))
        except (ValueError, RecursionError):
            body = None
        if not isinstance(body, dict):
            self._json_response({'error': 'Bad JSON'}, 400)
            return None
        return body

    # ── Endpoints ──
    def _serve_static(self, path):
        entry = STATIC.get(path)
        if not entry:
            self._send(404, 'text/plain; charset=utf-8', b'Not found')
            return
        name, ctype = entry
        with open(name, 'rb') as f:
            body = f.read()
        is_page = name == 'index.html'
        if is_page and self.command == 'GET' and self._allow('visit'):
            record_visit(self._client_ip(), self._client_country())
        csp  = PAGE_CSP if is_page else DATA_CSP
        etag = f'"{hashlib.sha256(body).hexdigest()[:32]}"'
        # Proxies may weaken the tag (W/"...") when they compress the response.
        if etag in self.headers.get('If-None-Match', ''):
            self.send_response(304)
            self.send_header('ETag', etag)
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('Content-Security-Policy', csp)
            self.end_headers()
            return
        self._send(200, ctype, body, cache='no-cache', csp=csp, extra=[('ETag', etag)])

    def _serve_analytics(self):
        if not ADMIN_KEY:
            self._json_response({'error': 'Not set up: HFW_ADMIN_KEY is missing on the server'}, 403)
            return
        # Percent-encoded by the page, because headers can't carry every character
        given = urllib.parse.unquote(self.headers.get('X-Admin-Key', ''))
        if hmac.compare_digest(given.encode('utf-8', 'replace'), ADMIN_KEY.encode('utf-8', 'replace')):
            self._json_response(get_analytics())
        elif self._allow('admin'):
            self._json_response({'error': 'Wrong key'}, 403)
        else:
            self._json_response({'error': 'Too many attempts — wait a minute'}, 429)

    def _track_event(self):
        """Client-reported UI interaction — see track() in app.js."""
        body = self._read_json()
        if body is None:
            return
        event, detail = body.get('event'), body.get('detail', '')
        if not (isinstance(event, str) and isinstance(detail, str)
                and detail in TRACK_EVENTS.get(event, ())):
            self._json_response({'error': 'Unknown event'}, 400)
            return
        if not self._allow('track'):
            self._json_response({'error': 'Too many requests'}, 429)
            return
        record_feature_event(event, detail)
        self._json_response({'ok': True})

    def _proxy_qrz_log(self):
        """
        Proxy POST requests to the QRZ Logbook API.
        Client sends JSON {key, options} → we POST to QRZ → return parsed response.
        """
        body = self._read_json()
        if body is None:
            return
        key  = str(body.get('key', '')).strip()
        opts = str(body.get('options', 'MAX:250,AFTERLOGID:0'))
        if not QRZ_KEY.fullmatch(key):
            self._json_response({'error': 'Missing or malformed QRZ API key'})
            return
        if not QRZ_OPTIONS.fullmatch(opts):
            self._json_response({'error': 'Unsupported options'}, 400)
            return
        if not self._allow('qrz'):
            self._json_response({'error': 'Too many requests — wait a minute and try again'})
            return

        try:
            _, raw = fetch_url(
                'https://logbook.qrz.com/api',
                timeout=20,
                data=urllib.parse.urlencode({
                    'KEY':    key,
                    'ACTION': 'FETCH',
                    'OPTION': opts,
                }).encode('utf-8'),
                headers={
                    'User-Agent':   f'HF-WATCH/{PORT} (hf-watch)',
                    'Content-Type': 'application/x-www-form-urlencoded',
                })
            # QRZ returns URL-encoded name=value pairs
            parsed = dict(urllib.parse.parse_qsl(raw.decode('utf-8'), keep_blank_values=True))
        except Exception as e:
            safe_print(f'  QRZ !! {type(e).__name__}: {e}')
            record_proxy_call('qrz', False)
            self._json_response({'error': 'Could not reach QRZ'})
            return

        result = parsed.get('RESULT', '').upper()
        if result == 'OK':
            record_proxy_call('qrz', True)
            self._json_response({
                'result': 'OK',
                'adif':   parsed.get('ADIF', ''),
                'count':  parsed.get('COUNT', '0'),
                'logids': parsed.get('LOGIDS', ''),
            })
        else:
            msg = parsed.get('REASON') or parsed.get('ERROR') or 'Unexpected reply from QRZ'
            safe_print(f'  QRZ ✗  {msg}')
            record_proxy_call('qrz', False)
            self._json_response({'error': msg, 'result': result})

    def _proxy_hamqsl(self):
        """Proxy HamQSL solar XML — their server doesn't send CORS headers."""
        data = _hamqsl.get()
        if data is None:
            self._json_response({'error': 'HamQSL unavailable'}, 502)
        else:
            self._send(200, 'text/xml', data, cache='public, max-age=300')

    def _proxy_owm(self):
        # /owm/{layer}/{z}/{x}/{y}.png?appid={key}
        # Proxies OWM tile requests to bypass browser CORS restrictions
        m = OWM_PATH.fullmatch(self.path)
        if not m:
            self._json_response({'error': 'Bad tile request'}, 400)
            return
        if not self._allow('owm'):
            self._json_response({'error': 'Too many requests'}, 429)
            return
        try:
            ctype, data = fetch_url(
                f'https://tile.openweathermap.org/map/{m[1]}?appid={m[2]}',
                timeout=10, headers={'User-Agent': 'HF-WATCH/2.0'})
            if not ctype.startswith('image/png'):
                raise ValueError(f'unexpected content type {ctype!r}')
        except Exception as e:
            safe_print(f'  OWM tile error: {e}')
            record_proxy_call('owm', False)
            self._json_response({'error': 'Tile unavailable'}, 502)
            return
        record_proxy_call('owm', True)
        # private: the URL contains the visitor's own API key
        self._send(200, 'image/png', data, cache='private, max-age=600')

    def _serve_dx(self):
        self._json_response(_spots.get())

    def log_message(self, fmt, *args):
        # Drop the query string (it can hold an API key) and any control
        # characters a client could use to forge or garble log lines.
        path = re.sub(r'\?\S*', '', str(args[0])) if args else ''
        path = ''.join(c if c.isprintable() else '?' for c in path)
        code = str(args[1]) if len(args) > 1 else ''
        skip = ('.css','.js','.png','.ico','.woff','.map','leaflet','favicon')
        if not any(s in path for s in skip):
            safe_print(f'  {code}  {path}')

if __name__ == '__main__':
    safe_print(f'''
  +----------------------------------------------+
  |           HF.WATCH  --  start.py             |
  +----------------------------------------------+
  |  Serving from:                               |
  |  {os.getcwd():<44s}|
  |                                              |
  |  Open -> http://localhost:{PORT}/               |
  |  Press  Ctrl+C  to stop                      |
  +----------------------------------------------+
''')
    try:
        init_db()
        threading.Thread(target=_prune_daily, daemon=True).start()
        ThreadingHTTPServer(('', PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        safe_print('\n  Stopped.')
        sys.exit(0)
