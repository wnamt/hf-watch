"""Runs start.py's real server with stand-in upstream services.
Usage: python tests/fake_server.py    (prints the port it chose)"""
import json, os, sys, tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ['HFW_STATS_DB']  = os.path.join(tempfile.mkdtemp(), 'stats.db')
os.environ['HFW_ADMIN_KEY'] = 'test-admin-key'
import start

ATTACK = '<img src=x onerror="window.PWNED=1">'

def fake_fetch(url, timeout=12, data=None, headers=None):
    if 'dxwatch.com' in url:
        spots = {str(1000 + i): [f'G4X{i}', '14010', f'W1AB{i}', '', '1200z'] for i in range(100)}
        spots['2000'] = [ATTACK, '14011', 'W1AW', '', '1200z']
        return 'application/json', json.dumps({'s': spots, 'ci': {ATTACK: [0]*6 + [52, 1]}}).encode()
    if 'hamqsl.com' in url:
        bad = ATTACK.replace('<', '&lt;').replace('"', '&quot;')
        return 'text/xml', (
            f'<solar><solardata><solarflux>150</solarflux><solarflareprob>{bad}</solarflareprob>'
            f'<calculatedconditions><band name="80m-40m" time="day">{bad}</band></calculatedconditions>'
            f'<calculatedvhfconditions><phenomenon name="E-Skip" location="europe">{bad}</phenomenon>'
            '</calculatedvhfconditions></solardata></solar>').encode()
    if 'qrz.com' in url:
        return 'text/plain', b'RESULT=OK&COUNT=1&LOGIDS=1&ADIF=%3CCALL%3A4%3EW1AW%3CGRIDSQUARE%3A4%3EFN31%3Ceor%3E'
    raise OSError('no stand-in for ' + url)

start.fetch_url    = fake_fetch
start.geoip_lookup = lambda ip, ip_hash: None

if __name__ == '__main__':
    start.init_db()
    server = start.ThreadingHTTPServer(('127.0.0.1', 0), start.Handler)
    print(server.server_port, flush=True)
    server.serve_forever()
