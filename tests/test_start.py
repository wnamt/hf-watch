import hashlib, http.client, json, os, sqlite3, tempfile, threading, time, unittest

import fake_server   # sets the environment, then imports start
import start


class Http(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        start.init_db()
        cls.server = start.ThreadingHTTPServer(('127.0.0.1', 0), start.Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        start._limiter = start.RateLimiter()

    def req(self, path, method='GET', body=None, **headers):
        c = http.client.HTTPConnection('127.0.0.1', self.server.server_port, timeout=10)
        c.request(method, path, body, {k.replace('_', '-'): v for k, v in headers.items()})
        r = c.getresponse()
        data = r.read()
        c.close()
        return r, data

    def post(self, path, obj, ctype='application/json'):
        return self.req(path, 'POST', json.dumps(obj), Content_Type=ctype)

    def test_static_files(self):
        for path in ('/', '/?x=1', '/index.html', '/hf-watch.html', '/app.js', '/style.css', '/leaflet.js', '/leaflet.css'):
            r, data = self.req(path)
            self.assertEqual(r.status, 200, path)
            self.assertTrue(data, path)
        r, _ = self.req('/')
        self.assertIn("script-src 'self';", r.headers['Content-Security-Policy'])
        r, data = self.req('/', If_None_Match='W/' + r.headers['ETag'])
        self.assertEqual((r.status, data), (304, b''))

    def test_nothing_else_is_served(self):
        for path in ('/start.py', '/.git/config', '/README.md', '/hfwatch-stats.db', '/tests/test_start.py',
                     '/../start.py', '/%2e%2e/start.py', '//etc/passwd'):
            for method in ('GET', 'HEAD'):
                self.assertEqual(self.req(path, method)[0].status, 404, path)

    def test_track_accepts_only_known_events(self):
        ok = {'event': 'view', 'detail': 'grid'}
        self.assertEqual(self.post('/track', ok)[0].status, 200)
        for bad in ({'event': 'view', 'detail': '<b>'}, {'event': 'x'}, {'event': ['view'], 'detail': 'grid'}, [1]):
            self.assertEqual(self.post('/track', bad)[0].status, 400, bad)
        self.assertEqual(self.post('/track', ok, 'text/plain')[0].status, 415)
        self.assertEqual(self.post('/track', {'event': 'x' * 5000})[0].status, 413)
        self.assertEqual(self.req('/track', 'POST', None, Content_Type='application/json', Content_Length='-1')[0].status, 413)

    def test_stats_carry_the_site_version(self):
        self.assertEqual(json.loads(self.req('/stats')[1])['version'], start.SITE_VERSION)
        self.assertEqual(start.SITE_VERSION, start._site_version())

    def test_track_rate_limit(self):
        codes = [self.post('/track', {'event': 'view', 'detail': 'grid'})[0].status for _ in range(65)]
        self.assertEqual((codes.count(200), codes.count(429)), (60, 5))

    def test_qrz_and_owm_validation(self):
        _, data = self.post('/qrz-log', {'key': 'AB-1', 'options': 'MAX:1,AFTERLOGID:0'})
        self.assertEqual(json.loads(data)['adif'], '<CALL:4>W1AW<GRIDSQUARE:4>FN31<eor>')
        self.assertEqual(self.post('/qrz-log', {'key': 'AB-1', 'options': 'ACTION:DELETE'})[0].status, 400)
        self.assertIn('error', json.loads(self.post('/qrz-log', {'key': 'a b&c'})[1]))
        for path in ('/owm/../x?appid=a', '/owm/clouds_new/1/0/0.png?appid=a&x=1', '/owm/other/1/0/0.png?appid=a'):
            self.assertEqual(self.req(path)[0].status, 400, path)

    def test_analytics_needs_the_key(self):
        self.assertEqual(self.req('/analytics')[0].status, 403)
        self.assertEqual(self.req('/analytics', X_Admin_Key='%ff%ed')[0].status, 403)
        r, data = self.req('/analytics', X_Admin_Key='test-admin-key')
        self.assertEqual(r.status, 200)
        self.assertIn('daily', json.loads(data))
        codes = [self.req('/analytics', X_Admin_Key='no')[0].status for _ in range(12)]
        self.assertEqual(codes[-1], 429)
        key, start.ADMIN_KEY = start.ADMIN_KEY, ''
        try:
            self.assertEqual(self.req('/analytics', X_Admin_Key='')[0].status, 403)
        finally:
            start.ADMIN_KEY = key

    def test_country_header(self):
        self.req('/', CF_Connecting_IP='8.8.8.8', CF_IPCountry='NZ')
        self.req('/', CF_Connecting_IP='8.8.4.4', CF_IPCountry='<b>')
        with start._db() as db:
            rows = dict(db.execute('SELECT ip_hash, country FROM visits'))
        self.assertEqual(rows[start.hash_ip('8.8.8.8')], 'NZ')
        self.assertIsNone(rows[start.hash_ip('8.8.4.4')])


class Spots(unittest.TestCase):
    def test_parse(self):
        nan = float('nan')
        spots = start.parse_spots(json.dumps({
            's': {'1': ['OLD', 7000, 'A'], '10': ['NEW', 7001, 'B'], '2': ['', 7002, 'C'], '3': ['X']},
            'ci': {'NEW': [0]*6 + [10, 20], 'B': [0]*6 + [nan, 1]},
        }).encode())
        self.assertEqual([s['dx'] for s in spots], ['NEW', 'OLD'])
        self.assertEqual((spots[0]['dx_lat'], spots[0]['dx_lon']), (10, 20))
        self.assertNotIn('de_lat', spots[0])
        self.assertEqual(start.parse_spots(b'<html>'), [])

    def test_https_first_then_http(self):
        urls, real = [], start.fetch_url
        def fetch(url, **kw):
            urls.append(url.split(':')[0])
            if urls[-1] == 'https':
                raise OSError('refused')
            return real(url)
        start.fetch_url, start._https_retry_at = fetch, 0.0
        try:
            self.assertTrue(start.load_spots()[0])
            self.assertTrue(start.load_spots()[0])
        finally:
            start.fetch_url, start._https_retry_at = real, 0.0
        self.assertEqual(urls, ['https', 'http', 'http'])

    def test_results_are_shared(self):
        calls = []
        cached = start.CachedFetch(lambda: (calls.append(1) or True, 'value'), 60)
        self.assertEqual([cached.get(), cached.get()], ['value', 'value'])
        self.assertEqual(len(calls), 1)


class Database(unittest.TestCase):
    def setUp(self):
        self.saved = start.DB_PATH, start._hash_key
        start.DB_PATH = os.path.join(tempfile.mkdtemp(), 'stats.db')
        self.backup = start.DB_PATH + '.before-0.8.2.bak'

    def tearDown(self):
        start.DB_PATH, start._hash_key = self.saved

    def old_db(self, *ages_in_days):
        """A database as v0.8.1 left it."""
        now = int(time.time())
        db = sqlite3.connect(start.DB_PATH)
        db.execute('CREATE TABLE visits (id INTEGER PRIMARY KEY AUTOINCREMENT, ip_hash TEXT NOT NULL, ts INTEGER NOT NULL)')
        old = hashlib.sha256(b'8.8.8.8').hexdigest()[:20]
        db.executemany('INSERT INTO visits (ip_hash, ts) VALUES (?,?)', [(old, now - d*86400) for d in ages_in_days])
        db.commit()
        db.close()
        return old

    def hashes(self, path):
        db = sqlite3.connect(path)
        try:
            return [r[0] for r in db.execute('SELECT ip_hash FROM visits')]
        finally:
            db.close()

    def test_upgrade_backs_up_then_rehashes_once(self):
        old = self.old_db(0, 1)
        start.init_db()
        start.init_db()
        self.assertEqual(self.hashes(start.DB_PATH), [start.hash_ip('8.8.8.8')] * 2)
        self.assertEqual(self.hashes(self.backup), [old] * 2)

    def test_no_backup_means_no_upgrade(self):
        old = self.old_db(0)
        os.mkdir(start.DB_PATH + '.bak.tmp')   # makes the copy fail
        start.init_db()
        self.assertEqual(self.hashes(start.DB_PATH), [old])

    def test_pruning_keeps_the_total(self):
        self.old_db(0, 400, 500)
        start.init_db()
        self.assertEqual(len(self.hashes(start.DB_PATH)), 1)
        self.assertEqual(start.get_stats()['total'], start.STATS_SEED + 3)
        start.prune_db()
        self.assertEqual(start.get_stats()['total'], start.STATS_SEED + 3)

    def test_old_backup_is_removed(self):
        self.old_db(0)
        start.init_db()
        start.prune_db()
        self.assertTrue(os.path.exists(self.backup))
        os.utime(self.backup, (0, time.time() - 31*86400))
        start.prune_db()
        self.assertFalse(os.path.exists(self.backup))


if __name__ == '__main__':
    unittest.main()
