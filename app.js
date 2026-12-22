// HF·WATCH dashboard. Version history is in CHANGELOG.md.
const APP_VERSION = '0.10.0';
document.getElementById('app-version').textContent = 'v' + APP_VERSION;
// ══════════════════════════════════════════
// HTML ESCAPING
// ══════════════════════════════════════════
// Wrap every value that didn't originate in this file — API responses, DX
// spots, log files, saved settings — before putting it into an HTML string.
function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, c =>
    ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

// ══════════════════════════════════════════
// STATE
// ══════════════════════════════════════════
const S = {
  callsign:   localStorage.getItem('hfw_call')           || '',
  grid:       normGrid(localStorage.getItem('hfw_grid')) || '',
  refresh:    parseInt(localStorage.getItem('hfw_refresh')     || '5'),
  dxRefresh:  parseInt(localStorage.getItem('hfw_dxrefresh')   || '60'),
  uiTheme:    localStorage.getItem('hfw_uitheme')        || 'standard',
  accentColor:localStorage.getItem('hfw_accent')         || 'white',
  owmKey:     localStorage.getItem('hfw_owmkey')         || '',
  qrzKey:     localStorage.getItem('hfw_qrzkey')         || '',
  adminKey:   localStorage.getItem('hfw_adminkey')       || '',
};

// ══════════════════════════════════════════
// CLOCK
// ══════════════════════════════════════════
const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
// Cache clock DOM elements — avoids 3 getElementById calls per second
const _clockTimeEl  = document.getElementById('clock-time');
const _clockDateEl  = document.getElementById('clock-date');
const _clockLocalEl = document.getElementById('clock-local');
// Cache timezone abbreviation — changes only at DST transitions (≤2×/year)
let _tzAbbr = '', _tzAbbrHour = -1;
function tickClock() {
  const d = new Date();
  const h=String(d.getUTCHours()).padStart(2,'0'), m=String(d.getUTCMinutes()).padStart(2,'0'), s=String(d.getUTCSeconds()).padStart(2,'0');
  _clockTimeEl.textContent = `${h}:${m}:${s}`;
  _clockDateEl.textContent = `${d.getUTCFullYear()} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2,'0')} UTC`;
  const localStr = d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:false});
  const localHour = d.getHours();
  if (localHour !== _tzAbbrHour) {
    _tzAbbr = d.toLocaleTimeString('en-US',{timeZoneName:'short'}).split(' ').pop();
    _tzAbbrHour = localHour;
  }
  _clockLocalEl.textContent = `${localStr} ${_tzAbbr}`;
}
setInterval(tickClock,1000); tickClock();

// ══════════════════════════════════════════
// MAP SELECTOR
// ══════════════════════════════════════════
let _activeMap='grid';

function switchMap(id, restoring = false) {
  _activeMap = id;
  if (!restoring) track('view', id);
  document.querySelectorAll('.msel-btn').forEach(b => b.classList.toggle('active', b.dataset.map===id));
  document.querySelectorAll('.map-view').forEach(v => v.classList.remove('active'));
  document.getElementById('mv-'+id).classList.add('active');
  setTimeout(() => {
    if (id==='grid')    { initMap();        window._map?.invalidateSize(); }
    if (id==='aurora')  { initAuroraView(); }
    if (id==='solar')   { initSolarView(); }
    if (id==='weather') { initWeatherMap(); _wxMap?.invalidateSize(); }
  }, 60);
}

document.querySelectorAll('.msel-btn').forEach(btn => {
  btn.addEventListener('click', () => switchMap(btn.dataset.map));
});

// ══════════════════════════════════════════
// SETTINGS
// ══════════════════════════════════════════
// ══════════════════════════════════════════
// THEMES
// ══════════════════════════════════════════
// ══════════════════════════════════════════
// UI THEMES — visual style (structure, fonts, backgrounds)
// ══════════════════════════════════════════
const UI_THEMES = {
  standard: {
    // Clean professional instrument panel — default
    // Uses Share Tech Mono throughout, compact letter-spacing
    '--bg-solid':         '#0a0a0a',
    '--bg2':              '#111111',
    '--bg3':              '#191919',
    '--font-ui':          "'DM Mono', monospace",
    '--ui-letter-spacing':'.02em',
  },
  digital: {
    // Original terminal/HUD aesthetic with Orbitron display font
    '--bg-solid':         '#070705',
    '--bg2':              '#0e0e0a',
    '--bg3':              '#151510',
    '--font-ui':          "'Orbitron', sans-serif",
    '--ui-letter-spacing':'.16em',
  },
};

// ══════════════════════════════════════════
// ACCENT COLORS — applied on top of any UI theme
// ══════════════════════════════════════════
const ACCENT_COLORS = {
  white: {
    '--amber':       '#d8d8d8',
    '--amber-dim':   '#888888',
    '--amber-bright':'#ffffff',
    '--amber-glow':  'rgba(220,220,220,0.10)',
    '--text':        '#d8d8d8',
    '--text-dim':    '#999999',
    '--border':      '#2a2a2a',
    '--border-lit':  '#444444',
  },
  amber: {
    '--amber':       '#ffaa00',
    '--amber-dim':   '#7a5000',
    '--amber-bright':'#ffcc44',
    '--amber-glow':  'rgba(255,170,0,0.14)',
    '--text':        '#ffaa00',
    '--text-dim':    '#c07800',
    '--border':      '#2a1f00',
    '--border-lit':  '#5a3a00',
  },
  green: {
    '--amber':       '#00cc66',
    '--amber-dim':   '#006633',
    '--amber-bright':'#33ff88',
    '--amber-glow':  'rgba(0,204,102,0.14)',
    '--text':        '#00cc66',
    '--text-dim':    '#009944',
    '--border':      '#002a15',
    '--border-lit':  '#005530',
  },
  blue: {
    '--amber':       '#44aaff',
    '--amber-dim':   '#0055aa',
    '--amber-bright':'#88ccff',
    '--amber-glow':  'rgba(68,170,255,0.14)',
    '--text':        '#44aaff',
    '--text-dim':    '#2288cc',
    '--border':      '#001a3a',
    '--border-lit':  '#003a7a',
  },
  purple: {
    '--amber':       '#bb77ff',
    '--amber-dim':   '#660099',
    '--amber-bright':'#dd99ff',
    '--amber-glow':  'rgba(187,119,255,0.14)',
    '--text':        '#bb77ff',
    '--text-dim':    '#8844cc',
    '--border':      '#1a003a',
    '--border-lit':  '#440077',
  },
  pink: {
    '--amber':       '#ff55bb',
    '--amber-dim':   '#aa0066',
    '--amber-bright':'#ff88cc',
    '--amber-glow':  'rgba(255,85,187,0.14)',
    '--text':        '#ff55bb',
    '--text-dim':    '#cc2288',
    '--border':      '#3a0022',
    '--border-lit':  '#7a0044',
  },
};

// Helper: get a CSS variable value from the current theme
function themeColor(varName) {
  return getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
}

// Apply UI theme (structure) + accent color
function applyTheme(uiTheme, accentColor) {
  S.uiTheme     = uiTheme     || S.uiTheme     || 'standard';
  S.accentColor = accentColor || S.accentColor || 'white';

  const ut  = UI_THEMES[S.uiTheme]     || UI_THEMES.standard;
  const ac  = ACCENT_COLORS[S.accentColor] || ACCENT_COLORS.white;
  const root = document.documentElement;

  // Apply structural theme vars
  Object.entries(ut).forEach(([k,v]) => root.style.setProperty(k, v));
  // Apply accent color vars on top
  Object.entries(ac).forEach(([k,v]) => root.style.setProperty(k, v));

  // Update swatch active states
  document.querySelectorAll('.sp-uitheme-btn').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.uitheme === S.uiTheme));
  document.querySelectorAll('.sp-accent-swatch').forEach(sw =>
    sw.classList.toggle('active', sw.dataset.accent === S.accentColor));

  // Redraw grid/greyline with new theme colors
  setTimeout(() => {
    try {
      if (window._map) drawGrid(window._map);
      if (_gridGreyOn && _greySun) renderGridGreyCanvas();
    } catch(e) {}
  }, 0);
}

function saveState() {
  localStorage.setItem('hfw_call',      S.callsign);
  localStorage.setItem('hfw_grid',      S.grid);
  localStorage.setItem('hfw_refresh',   S.refresh);
  localStorage.setItem('hfw_dxrefresh',  S.dxRefresh);
  localStorage.setItem('hfw_uitheme',   S.uiTheme);
  localStorage.setItem('hfw_accent',    S.accentColor);
  localStorage.setItem('hfw_owmkey',    S.owmKey);
  localStorage.setItem('hfw_qrzkey',    S.qrzKey);
  localStorage.setItem('hfw_adminkey',  S.adminKey);
  const badge = document.getElementById('qth-badge');
  if (badge) badge.textContent = (S.callsign||S.grid) ? `${S.callsign||'---'} / ${S.grid||'----'}` : '';
  const hdrCall = document.getElementById('hdr-callsign');
  if (S.callsign) { hdrCall.textContent = S.callsign; hdrCall.classList.remove('empty'); }
  else { hdrCall.textContent = '⚙ SET CALLSIGN'; hdrCall.classList.add('empty'); }
}


function openSettings() {
  document.getElementById('s-call').value      = S.callsign;
  document.getElementById('s-grid').value      = S.grid;
  document.getElementById('s-refresh').value   = S.refresh;
  document.getElementById('s-dxrefresh').value  = S.dxRefresh;
  document.getElementById('s-owmkey').value    = S.owmKey;
  document.getElementById('s-qrzkey').value    = S.qrzKey;
  document.getElementById('s-adminkey').value  = S.adminKey;
  // Reflect current selections
  document.querySelectorAll('.sp-uitheme-btn').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.uitheme === S.uiTheme));
  document.querySelectorAll('.sp-accent-swatch').forEach(sw =>
    sw.classList.toggle('active', sw.dataset.accent === S.accentColor));
  document.getElementById('settings-overlay').classList.add('open');
  document.body.classList.add('panel-open');
  const focusEl = S.callsign ? 's-grid' : 's-call';
  setTimeout(() => document.getElementById(focusEl).focus(), 80);
  loadAnalytics();
}

function commitSettings() {
  const newCall      = document.getElementById('s-call').value.toUpperCase().replace(/[^A-Z0-9/]/g,'').trim();
  const typedGrid    = document.getElementById('s-grid').value.trim().toUpperCase();
  const gridOk       = typedGrid === '' || normGrid(typedGrid) === typedGrid;
  const newGrid      = gridOk ? typedGrid : S.grid;
  if (!gridOk) showToast(`"${typedGrid}" isn't a grid square — use a format like DN17 or DN17AB`, 5000);
  const newRef       = Math.max(5,  Math.min(60,  parseInt(document.getElementById('s-refresh').value)    || S.refresh));
  const newDxRef      = Math.max(30,  Math.min(300, parseInt(document.getElementById('s-dxrefresh').value)   || S.dxRefresh));

  const dxRefChanged = newDxRef !== S.dxRefresh;
  S.callsign = newCall; S.grid = newGrid; S.refresh = newRef;
  S.dxRefresh = newDxRef;
  S.owmKey = document.getElementById('s-owmkey').value.trim();
  S.qrzKey = document.getElementById('s-qrzkey').value.trim();
  S.adminKey = document.getElementById('s-adminkey').value.trim();
  saveState();

  if (dxRefChanged && _dxActive) { clearInterval(_dxTimer); _dxTick = S.dxRefresh; _dxTimer = setInterval(dxTick, 1000); }
  scheduleRefresh();
}

// ── API key show/hide toggle ──────────────────────────────────────────────────
function toggleKeyVis(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isHidden = input.type === 'password';
  input.type = isHidden ? 'text' : 'password';
  btn.textContent = isHidden ? '🙈' : '👁';
}

function closeSettings() {
  commitSettings();
  // Re-mask all key fields on close for privacy
  ['s-owmkey','s-qrzkey','s-adminkey'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.type = 'password';
  });
  // Reset show buttons back to eye icon
  document.querySelectorAll('[data-keyvis]').forEach(btn => btn.textContent = '👁');
  document.getElementById('settings-overlay').classList.remove('open');
  document.body.classList.remove('panel-open');
}

// No inline scripts or on*="" attributes in index.html: the Content-Security-Policy in start.py blocks them
document.getElementById('sp-close-btn').addEventListener('click', closeSettings);
document.getElementById('an-load-btn').addEventListener('click', loadAnalytics);
document.querySelectorAll('[data-keyvis]').forEach(btn =>
  btn.addEventListener('click', () => toggleKeyVis(btn.dataset.keyvis, btn)));
document.querySelectorAll('.aurora-img, .solar-img').forEach(img =>
  img.addEventListener('error', () => { img.style.opacity = '.2'; }));

// Open on settings button
document.getElementById('settings-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  const ov = document.getElementById('settings-overlay');
  if (ov.classList.contains('open')) { closeSettings(); } else { openSettings(); }
});

// Click outside panel → save & close
document.getElementById('settings-overlay').addEventListener('click', (e) => {
  if (!document.getElementById('settings-panel').contains(e.target)) closeSettings();
});

// Stop clicks inside panel from bubbling to overlay
document.getElementById('settings-panel').addEventListener('click', (e) => e.stopPropagation());

// Uppercase callsign/grid as you type
document.getElementById('s-call').addEventListener('input', (e) => {
  const pos = e.target.selectionStart;
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9/]/g,'');
  e.target.setSelectionRange(pos, pos);
});
document.getElementById('s-grid').addEventListener('input', (e) => {
  const pos = e.target.selectionStart;
  e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'');
  e.target.setSelectionRange(pos, pos);
});

// Enter/Escape in any settings field
['s-call','s-grid','s-refresh','s-dxrefresh'].forEach(id => {
  document.getElementById(id).addEventListener('keydown', (e) => {
    if (e.key === 'Enter') closeSettings();
    if (e.key === 'Escape') document.getElementById('settings-overlay').classList.remove('open');
  });
});

// UI Theme buttons
document.querySelectorAll('.sp-uitheme-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    S.uiTheme = btn.dataset.uitheme;
    applyTheme(S.uiTheme, S.accentColor);
    saveState();
  });
});

// Accent color swatches
document.querySelectorAll('.sp-accent-swatch').forEach(sw => {
  sw.addEventListener('click', () => {
    S.accentColor = sw.dataset.accent;
    applyTheme(S.uiTheme, S.accentColor);
    saveState();
  });
});

// ── Solar stat tooltips — reuse alert tooltip engine ─────────────────────────
document.querySelectorAll('[data-tip]').forEach(el => {
  const text = el.getAttribute('data-tip');
  el.style.cursor = 'help';
  el.addEventListener('mouseenter', (e) => {
    clearTimeout(_alertTipTimer);
    _alertTip.innerHTML = text.replace(/\n/g, '<br>');
    _alertTip.className = '';
    _alertTip.style.display = 'block';
    positionAlertTip(e);
  });
  el.addEventListener('mousemove', positionAlertTip);
  el.addEventListener('mouseleave', hideAlertTip);
});
saveState();
applyTheme(S.uiTheme, S.accentColor); // restore saved theme on every page load
document.getElementById('refresh-btn').addEventListener('click', fetchAll);

// ══════════════════════════════════════════
// STATUS
// ══════════════════════════════════════════
function setStatus(state, msg) {
  document.getElementById('dot').className = 'dot'+(state==='ok'?'':state==='stale'?' stale':' err');
  document.getElementById('status-msg').textContent = msg;
}

// ══════════════════════════════════════════
// DATA SOURCES
// ══════════════════════════════════════════
const NOAA   = 'https://services.swpc.noaa.gov';
const HAMQSL = '/hamqsl'; // proxied through start.py to avoid CORS block

async function safeFetch(url, type='json') {
  try {
    const r = await fetch(url,{cache:'no-store'}); if(!r.ok) throw new Error(r.status);
    if(type==='xml')  return new DOMParser().parseFromString(await r.text(),'text/xml');
    if(type==='text') return await r.text();
    return await r.json();
  } catch(e) { return null; }
}

async function fetchNoaaDailySolar() {
  const text = await safeFetch(`${NOAA}/text/daily-solar-indices.txt`,'text');
  if (!text) return null;
  const lines = text.split('\n').map(l=>l.trim()).filter(l=>/^(19|20)\d{2}\s+\d/.test(l));
  if (!lines.length) return null;
  for (let i=lines.length-1;i>=0;i--) {
    const parts=lines[i].split(/\s+/); if(parts.length<5) continue;
    const nums=parts.slice(3).map(v=>({raw:v,n:parseFloat(v)}));
    const valid=idx=>nums[idx]&&!isNaN(nums[idx].n)&&!nums[idx].raw.startsWith('-');
    const sfi=valid(0)?nums[0].n:null;
    let ssn=null;
    for(let j=1;j<Math.min(nums.length,6);j++){if(valid(j)&&nums[j].n>=0&&nums[j].n<500&&nums[j].n!==sfi){ssn=nums[j].n;break;}}
    let ap=null;
    for(let j=Math.min(nums.length-1,9);j>=2;j--){if(valid(j)&&nums[j].n>=0&&nums[j].n<=400){ap=nums[j].n;break;}}
    if(sfi!==null) return {sfi,ssn,ap};
  }
  return null;
}

function xv(xml,tag){const el=xml&&xml.querySelector(tag);return el?el.textContent.trim():null;}

// ══════════════════════════════════════════
// RENDER HELPERS
// ══════════════════════════════════════════
function setBig(id,val,color){const el=document.getElementById(id);el.textContent=val;el.style.color=color||'var(--amber-bright)';el.style.textShadow='none';}
function condClass(v){if(!v)return'cond cond-U';const l=v.toLowerCase();return l==='good'?'cond cond-G':l==='fair'?'cond cond-F':l==='poor'?'cond cond-P':'cond cond-U';}
function condLabel(v){if(!v)return'–';const l=v.toLowerCase();return l==='good'?'GOOD':l==='fair'?'FAIR':l==='poor'?'POOR':esc(v.toUpperCase());}

function renderSFI(xml,noaa){
  const raw=xml?xv(xml,'solarflux'):null, v=raw?parseInt(raw):(noaa?.sfi?Math.round(noaa.sfi):NaN);
  if(isNaN(v)){document.getElementById('sfi').textContent='N/A';return;}
  const c=v>=150?'var(--green)':v>=100?'var(--amber-bright)':v>=80?'var(--yellow)':'var(--red)';
  setBig('sfi',v,c);
  document.getElementById('sfi-note').textContent=v>=150?'Excellent':v>=120?'Very Good':v>=100?'Good':v>=80?'Fair':'Poor';
}
function renderSSN(xml,noaa){
  const raw=xml?xv(xml,'sunspots'):null, v=raw?parseInt(raw):(noaa?.ssn!=null?Math.round(noaa.ssn):NaN);
  if(isNaN(v)){document.getElementById('ssn').textContent='N/A';return;}
  setBig('ssn',v,v>100?'var(--green)':v>50?'var(--amber-bright)':'var(--yellow)');
  document.getElementById('ssn-note').textContent='Solar Cycle 25';
}
function renderKP(kpData,xml){
  let current=NaN,history=[];
  if(kpData){
    let rows=Array.isArray(kpData)?kpData:[];
    if(rows.length&&Array.isArray(rows[0])&&isNaN(parseFloat(rows[0][1])))rows=rows.slice(1);
    if(rows.length&&!Array.isArray(rows[0]))rows=rows.map(r=>[r.time_tag||r.time,r.kp_index??r.kp??r.Kp??r.estimated_kp??null]);
    const ext=r=>{for(const i of[1,2,3]){const v=parseFloat(r[i]);if(!isNaN(v)&&v>=0&&v<=9)return v;}return null;};
    const all=rows.map(ext).filter(v=>v!==null); history=all.slice(-9); if(all.length)current=all[all.length-1];
  }
  if(isNaN(current)&&xml){const v=parseFloat(xv(xml,'kindex'));if(!isNaN(v))current=v;}
  if(isNaN(current)){document.getElementById('kp').textContent='N/A';return;}
  const c=current<2?'var(--green)':current<4?'var(--yellow)':current<6?'#ff8800':'var(--red)';
  setBig('kp',current.toFixed(1),c);
  const st=document.getElementById('kp-status');
  st.textContent=current<2?'Quiet':current<4?'Unsettled':current<5?'Active':current<6?'G1 Storm':current<7?'G2 Storm':'G3+ Storm';
  st.style.color=c;
  const bars=document.getElementById('kp-bars'), nums=document.getElementById('kp-nums');
  const disp=history.length>=8?history:[...Array(Math.max(0,9-history.length)).fill(null),...history];
  bars.innerHTML=''; nums.innerHTML='';
  disp.forEach((v,i)=>{
    const bar=document.createElement('div'); bar.className='kp-bar'+(i===disp.length-1?' current':'');
    const val=v??0; bar.style.height=Math.max(3,(val/9)*30)+'px';
    if(v!==null){const bc=val<2?'#2eff88':val<4?'#ffd700':val<6?'#ff8800':'#ff3a3a';bar.style.background=bc;bar.style.boxShadow=`0 0 4px ${bc}66`;}
    bars.appendChild(bar);
    const lbl=document.createElement('span');lbl.textContent=v!=null?v.toFixed(1):'–';nums.appendChild(lbl);
  });
}
function renderXRay(xrData){
  const el=document.getElementById('xray');
  if(!xrData||xrData.length<2){el.textContent='N/A';return;}
  const rows=xrData.filter(r=>r.energy==='0.1-0.8nm'||(Array.isArray(r)&&r.length>2));
  const last=rows[rows.length-1]; if(!last){el.textContent='N/A';return;}
  const flux=parseFloat(last.flux??last[1]??0); if(isNaN(flux)){el.textContent='N/A';return;}
  let cls,c;
  if(flux>=1e-3){cls='X'+(flux/1e-3).toFixed(1);c='var(--red)';}
  else if(flux>=1e-4){cls='M'+(flux/1e-4).toFixed(1);c='#ff8800';}
  else if(flux>=1e-5){cls='C'+(flux/1e-5).toFixed(1);c='var(--yellow)';}
  else if(flux>=1e-6){cls='B'+(flux/1e-6).toFixed(1);c='var(--amber-bright)';}
  else{cls='A'+(flux/1e-7).toFixed(1);c='var(--green)';}
  el.textContent=cls;el.style.color=c;el.style.textShadow='none';
  document.getElementById('xray-note').textContent=flux>=1e-3?'⚠ Major flare':flux>=1e-4?'Moderate flare':flux>=1e-5?'Minor flare':flux>=1e-6?'Low activity':'Quiet sun';
}
function renderAIndex(xml,noaa){
  const raw=xml?xv(xml,'aindex'):null, v=raw?parseInt(raw):(noaa?.ap!=null?Math.round(noaa.ap):NaN);
  if(isNaN(v)){document.getElementById('aindex').textContent='N/A';return;}
  const c=v<=7?'var(--green)':v<=15?'var(--yellow)':v<=29?'#ff8800':'var(--red)';
  setBig('aindex',v,c);
  const el=document.getElementById('aindex-lbl');
  el.textContent=v<=7?'Quiet':v<=15?'Unsettled':v<=29?'Active':v<=49?'Minor Storm':'Major Storm'; el.style.color=c;
}
// NOAA retired products/solar-wind/*-7-day.json (404 as of 2026). The
// real-time solar wind (RTSW) feeds replace them: newest-first objects from
// several spacecraft (ACE, IMAP, SOLAR1…), with the operational one "active".
// Returns rows shaped like the old array-of-arrays products so
// renderSolarWind() works with either source.
async function fetchSolarWind(kind){
  const rtsw = await safeFetch(`${NOAA}/json/rtsw/rtsw_${kind}_1m.json`);
  const field = kind==='wind' ? 'proton_speed' : 'bz_gsm';
  if (Array.isArray(rtsw) && rtsw.length) {
    const ok = rtsw.filter(r => r && r[field]!=null && !isNaN(parseFloat(r[field])))
                   .sort((a,b) => (b.time_tag||'').localeCompare(a.time_tag||''));
    if (ok.length) {
      // Prefer the active spacecraft if it reported within 30 min of the newest row
      const newest = Date.parse(ok[0].time_tag+'Z');
      const act = ok.find(r => r.active && newest - Date.parse(r.time_tag+'Z') <= 30*60e3);
      const r = act || ok[0];
      return kind==='wind'
        ? [['time_tag','density','speed','temperature'], [r.time_tag, r.proton_density, r.proton_speed, r.proton_temperature]]
        : [['time_tag','bx_gsm','by_gsm','bz_gsm','lon_gsm','lat_gsm','bt'], [r.time_tag, r.bx_gsm, r.by_gsm, r.bz_gsm, r.phi_gsm, r.theta_gsm, r.bt]];
    }
  }
  // Fallback: legacy product, in case it comes back
  return safeFetch(`${NOAA}/products/solar-wind/${kind==='wind'?'plasma':'mag'}-7-day.json`);
}

function renderSolarWind(plasma,mag){
  if(plasma&&plasma.length>1){const last=plasma[plasma.length-1];const idx=Array.isArray(plasma[0])?plasma[0].indexOf('speed'):2;const speed=parseFloat(last[idx>=0?idx:2]);if(!isNaN(speed)){const c=speed>600?'var(--red)':speed>450?'var(--yellow)':'var(--green)';setBig('sw-speed',Math.round(speed),c);}}else document.getElementById('sw-speed').textContent='N/A';
  if(mag&&mag.length>1){const last=mag[mag.length-1];const bzIdx=Array.isArray(mag[0])?mag[0].indexOf('bz_gsm'):3;const btIdx=Array.isArray(mag[0])?mag[0].indexOf('bt'):6;const bz=parseFloat(last[bzIdx>=0?bzIdx:3]);const bt=parseFloat(last[btIdx>=0?btIdx:6]);if(!isNaN(bz)){const bzColor=bz<-5?'var(--red)':bz<0?'var(--yellow)':'var(--green)';document.getElementById('sw-bz').innerHTML=`<span style="color:${bzColor}">${bz>=0?`Bz +${bz.toFixed(1)}`:`Bz ${bz.toFixed(1)}`} nT${!isNaN(bt)?` | Bt ${bt.toFixed(1)}`:''}`;}}
}

// ══════════════════════════════════════════
// BAND CONDITIONS  (3-column sidebar)
// ══════════════════════════════════════════
const BAND_META=[{key:'80m-40m',label:'80m/40m'},{key:'30m-20m',label:'30m/20m'},{key:'17m-15m',label:'17m/15m'},{key:'12m-10m',label:'12m/10m'}];

function renderBands(xml,noaa,kp=2){
  const tbody=document.getElementById('band-tbody'), src=document.getElementById('bc-source');
  if(!xml){renderBandsDerived(noaa?.sfi||70,kp);src.textContent='derived';return;}
  const nodes=xml.querySelectorAll('calculatedconditions band');
  if(!nodes.length){renderBandsDerived(parseInt(xv(xml,'solarflux'))||noaa?.sfi||70,parseFloat(xv(xml,'kindex'))||kp);src.textContent='derived';return;}
  const cm={};
  nodes.forEach(b=>{const n=b.getAttribute('name'),t=b.getAttribute('time');if(!cm[n])cm[n]={};cm[n][t]=b.textContent.trim();});
  tbody.innerHTML=BAND_META.map(b=>{const d=cm[b.key]?.day,n=cm[b.key]?.night;return`<tr><td><span class="band-name">${b.label}</span></td><td><span class="${condClass(d)}">${condLabel(d)}</span></td><td><span class="${condClass(n)}">${condLabel(n)}</span></td></tr>`;}).join('');
  src.textContent='HamQSL'; src.style.color='var(--green)';
}
function renderBandsDerived(sfi,kp){
  // Day propagation:
  //   Low bands (80m/40m): hurt by D-layer — HIGH SFI = MORE absorption = WORSE during day
  //   Mid bands (30m/20m): reliable workhorse, open most conditions
  //   High bands (17m/15m): need moderate SFI, close earlier at night
  //   Top bands (12m/10m): need high SFI, mostly closed at night
  function calcDay(band){
    if(band==='low'){  // 80m/40m — D-layer is the enemy
      if(kp>=5)                        return'Poor';
      if(sfi>=130&&kp>=3)              return'Poor';
      if(sfi>=130)                     return'Fair';   // heavy D-layer
      if(sfi>=90&&kp<=3)              return'Fair';   // moderate absorption
      if(kp<=4)                        return'Good';   // low SFI = less D-layer
      return'Fair';
    }
    if(band==='mid'){  // 30m/20m — backbone bands
      if(kp>=5)                        return'Poor';
      if(sfi>=70&&kp<=3)              return'Good';
      if(sfi>=60&&kp<=4)              return'Fair';
      return'Poor';
    }
    if(band==='hi'){   // 17m/15m — needs moderate flux
      if(kp>=4)                        return'Poor';
      if(sfi>=100&&kp<=2)             return'Good';
      if(sfi>=80&&kp<=3)              return'Fair';
      return'Poor';
    }
    if(band==='top'){  // 12m/10m — needs high flux
      if(kp>=3)                        return'Poor';
      if(sfi>=130&&kp<=2)             return'Good';
      if(sfi>=110&&kp<=2)             return'Fair';
      return'Poor';
    }
  }
  function calcNight(band){
    if(band==='low'){  // 80m/40m — D-layer gone, usually reliable
      if(kp>=6)                        return'Poor';
      if(kp<=4)                        return'Good';
      return'Fair';
    }
    if(band==='mid'){  // 30m/20m
      if(kp>=5)                        return'Poor';
      if(sfi>=70&&kp<=3)              return'Good';
      if(kp<=4)                        return'Fair';
      return'Poor';
    }
    if(band==='hi'){   // 17m/15m — tends to close after dark
      if(sfi>=110&&kp<=2)             return'Good';
      if(sfi>=90&&kp<=3)              return'Fair';
      return'Poor';
    }
    if(band==='top'){  // 12m/10m — almost always closed at night
      if(sfi>=150&&kp<=1)             return'Fair';
      return'Poor';
    }
  }
  const model=[{label:'80m/40m',band:'low'},{label:'30m/20m',band:'mid'},{label:'17m/15m',band:'hi'},{label:'12m/10m',band:'top'}];
  document.getElementById('band-tbody').innerHTML=model.map(b=>{const d=calcDay(b.band),n=calcNight(b.band);return`<tr><td><span class="band-name">${b.label}</span></td><td><span class="${condClass(d)}">${condLabel(d)}</span></td><td><span class="${condClass(n)}">${condLabel(n)}</span></td></tr>`;}).join('');
}

// ── Toast notification ───────────────────────────────────────────────────────
let _toastTimer = null;
function showToast(msg, duration = 3000) {
  const el = document.getElementById('hfw-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('visible'), duration);
}

// ── Alert tooltip ─────────────────────────────────────────────────────────────
const _alertTip = document.getElementById('alert-tooltip');
let   _alertTipTimer = null;

function showAlertTip(e, fullMsg, time, isWarn) {
  clearTimeout(_alertTipTimer);
  _alertTip.innerHTML = `<span class="tt-time">${esc(time)}</span>${esc(fullMsg.trim())}`;
  _alertTip.className = isWarn ? 'warn' : '';
  _alertTip.style.display = 'block';
  positionAlertTip(e);
}

function positionAlertTip(e) {
  const pad = 14;
  const tw = _alertTip.offsetWidth, th = _alertTip.offsetHeight;
  // Use touch coordinates if available (mobile), fall back to mouse
  const cx = e.touches ? e.touches[0].clientX : e.clientX;
  const cy = e.touches ? e.touches[0].clientY : e.clientY;
  let x = cx + pad, y = cy + pad;
  // Clamp fully within viewport
  if (x + tw > window.innerWidth  - pad) x = Math.max(pad, cx - tw - pad);
  if (y + th > window.innerHeight - pad) y = Math.max(pad, cy - th - pad);
  // Hard clamp — never allow negative or off-screen
  x = Math.max(pad, Math.min(x, window.innerWidth  - tw - pad));
  y = Math.max(pad, Math.min(y, window.innerHeight - th - pad));
  _alertTip.style.left = `${x}px`;
  _alertTip.style.top  = `${y}px`;
}

function hideAlertTip() {
  _alertTipTimer = setTimeout(() => { _alertTip.style.display = 'none'; }, 80);
}

// Dismiss any open tooltip on touch outside (mobile sticky fix)
document.addEventListener('touchstart', (e) => {
  if (_alertTip.style.display !== 'none' && !e.target.closest('[data-tip]') && !e.target.closest('.alert-row')) {
    hideAlertTip();
  }
}, { passive: true });

let _lastAlertsHash = '';   // skip DOM rebuild when alerts data is unchanged

function renderAlerts(data) {
  const el = document.getElementById('alerts-list');
  if (!data || !data.length) {
    if (_lastAlertsHash === 'none') return;  // already showing no-alerts
    _lastAlertsHash = 'none';
    el.innerHTML = '<span style="color:var(--green);font-size:.66rem;">✓ No active alerts</span>';
    document.getElementById('alert-ct').textContent = '';
    return;
  }
  const items = data.slice(0, 6);
  // Cheap signature — join issue_times; rebuild only when alerts actually change
  const sig = items.map(a => a.issue_time || '').join('|');
  if (sig === _lastAlertsHash) return;
  _lastAlertsHash = sig;

  document.getElementById('alert-ct').textContent = `(${items.length})`;
  el.innerHTML = items.map((a, i) => {
    const fullMsg  = (a.message || '').trim();
    const headline = fullMsg.split('\n')[0] || '';
    const time     = (a.issue_time || '').substring(0, 16);
    const isWarn   = /warning|storm|watch/i.test(headline);
    return `<div class="alert-row" data-idx="${i}">`
      + `<span class="alert-time">${esc(time)}</span>`
      + `<span class="alert-msg${isWarn ? ' warn' : ''}">${esc(headline.substring(0, 100))}</span>`
      + `</div>`;
  }).join('');

  // Wire tooltip events — store full messages keyed by index
  const fullMsgs = items.map(a => ({
    msg:    (a.message  || '').trim(),
    time:   (a.issue_time || '').substring(0, 16),
    isWarn: /warning|storm|watch/i.test((a.message || '').split('\n')[0]),
  }));

  el.querySelectorAll('.alert-row').forEach(row => {
    const d = fullMsgs[parseInt(row.dataset.idx)];
    row.addEventListener('mouseenter', (e) => showAlertTip(e, d.msg, d.time, d.isWarn));
    row.addEventListener('mousemove',  (e) => positionAlertTip(e));
    row.addEventListener('mouseleave', ()  => hideAlertTip());
  });
}

// ══════════════════════════════════════════
// VHF CONDITIONS
// ══════════════════════════════════════════
function vhfCondClass(v){
  if(!v)return'cond cond-U';const l=v.toLowerCase();
  if(/\bopen\b|\bactive\b|\bgood\b|\blikely\b/.test(l))   return'cond cond-G';
  if(/\bpossible\b|\bfair\b/.test(l))                      return'cond cond-F';
  if(/\bclosed\b|\bpoor\b|\bquiet\b|\bunlikely\b/.test(l)) return'cond cond-P';
  return'cond cond-U';
}
function vhfCondLabel(v){ return v?esc(v.replace(/band /i,'').toUpperCase()):'–'; }

// Row renderers — returns a <tr> string
function vhfCondRow(label,val){
  return`<tr><td><span class="band-name">${label}</span></td><td><span class="${vhfCondClass(val)}">${vhfCondLabel(val)}</span></td></tr>`;
}
function vhfTextRow(label,val,color='var(--text-primary)'){
  return`<tr><td><span class="band-name">${label}</span></td><td style="text-align:right;font-family:var(--font-ui);font-size:.56rem;color:${color};padding-right:4px;">${esc(val)}</td></tr>`;
}

function renderVHF(xml,noaa,kp){
  const src=document.getElementById('vhf-source');
  if(xml){
    const nodes=xml.querySelectorAll('calculatedvhfconditions phenomenon');
    if(nodes.length){
      const cm={}, at={};
      nodes.forEach(n=>{
        const key=`${n.getAttribute('name')}|${n.getAttribute('location')}`;
        cm[key]=n.textContent.trim();
        at[key]={lat:n.getAttribute('latdegree')};
      });

      // Aurora boundary latitude — prefer XML attribute, fall back to Kp formula
      // NB: HamQSL's phenomenon name is "vhf-aurora", not "aurora".
      const aurLat = at['vhf-aurora|northern_hemi']?.lat
        ? parseFloat(at['vhf-aurora|northern_hemi'].lat).toFixed(1)
        : Math.max(40, 66.5 - kp * 2.5).toFixed(1);

      // Solar flare probability from HamQSL XML
      const flareProb = xv(xml,'solarflareprob');

      // EME degradation derived from Kp (not in HamQSL VHF section)
      const emeVal = kp<=2?'Good':kp<=4?'Fair':'Poor';

      // HamQSL doesn't always break Es out per-band/region — it may only
      // publish a generic "europe"/"north_america" reading, or none at all.
      // Prefer the band-specific reading, fall back to the region's generic
      // reading, then to a seasonal estimate — so a row is never blank just
      // because HamQSL happened not to publish that exact combination today.
      const month=new Date().getUTCMonth()+1;
      const es6Seasonal = (month>=5&&month<=8) ? 'Likely'
                        : (month===4||month===9||month===10||month<=1||month>=12) ? 'Possible' : 'Unlikely';
      const es4Seasonal = (month>=5&&month<=8) ? 'Possible' : 'Unlikely';
      const es2Seasonal = (month>=6&&month<=7) ? 'Possible' : 'Unlikely';
      const auroraSeasonal = kp>=5?'Active':kp>=3?'Possible':'Quiet';
      let usedFallback = false;
      const pick = (...vals) => {
        for (const v of vals) if (v !== undefined) return v;
      };
      const live = (specific, generic, seasonal) => {
        const v = pick(cm[specific], cm[generic]);
        if (v === undefined) { usedFallback = true; return seasonal; }
        return v;
      };

      const rows = [
        vhfTextRow('Aur Lat', `${aurLat}°`, 'var(--text-primary)'),
        vhfCondRow('Aurora',  live('vhf-aurora|northern_hemi', undefined,          auroraSeasonal)),
        vhfCondRow('6m EsEU', live('E-Skip|europe_6m',         'E-Skip|europe',    es6Seasonal)),
        vhfCondRow('4m EsEU', live('E-Skip|europe_4m',         'E-Skip|europe',    es4Seasonal)),
        vhfCondRow('2m EsEU', live('E-Skip|europe_2m',         'E-Skip|europe',    es2Seasonal)),
        vhfCondRow('6m EsNA', live('E-Skip|north_america_6m',  'E-Skip|north_america', es6Seasonal)),
        vhfCondRow('2m EsNA', live('E-Skip|north_america_2m',  'E-Skip|north_america', es2Seasonal)),
        vhfCondRow('EME Deg', emeVal),
        flareProb ? vhfTextRow('Flare Prb', `${flareProb}%`,
          parseInt(flareProb)>=50?'var(--red)':parseInt(flareProb)>=20?'var(--yellow)':'var(--green)') : '',
      ].filter(Boolean);

      if(rows.length>=3){
        document.getElementById('vhf-tbody').innerHTML=rows.join('');
        if(src){src.textContent=usedFallback?'HamQSL + est.':'HamQSL';src.style.color='var(--green)';}
        return;
      }
    }
  }
  renderVHFDerived(kp);
  if(src){src.textContent='derived';src.style.color='';}
}

function renderVHFDerived(kp){
  const month=new Date().getUTCMonth()+1;
  const aurLat = Math.max(40, 66.5 - kp * 2.5).toFixed(1);

  // Aurora scatter: high Kp = Active (good for VHF aurora DX)
  const auroraV = kp>=5?'Active':kp>=3?'Possible':'Quiet';

  // 6m Sporadic-E: Northern Hemisphere seasonal peak May–Aug
  const es6V = (month>=5&&month<=8) ? 'Likely'
             : (month===4||month===9||month===10||month<=1||month>=12) ? 'Possible'
             : 'Unlikely';

  // 4m Es: slightly narrower seasonal window than 6m
  const es4V = (month>=5&&month<=8) ? 'Possible' : 'Unlikely';

  // 2m Es: rare, typically only at Es season peaks
  const es2V = (month>=6&&month<=7) ? 'Possible' : 'Unlikely';

  // EME degradation: low Kp = quieter ionosphere = better
  const emeV = kp<=2?'Good':kp<=4?'Fair':'Poor';

  document.getElementById('vhf-tbody').innerHTML=[
    vhfTextRow('Aur Lat', `${aurLat}°`),
    vhfCondRow('Aurora',   auroraV),
    vhfCondRow('6m EsEU',  es6V),
    vhfCondRow('4m EsEU',  es4V),
    vhfCondRow('2m EsEU',  es2V),
    vhfCondRow('6m EsNA',  es6V),
    vhfCondRow('2m EsNA',  es2V),
    vhfCondRow('EME Deg',  emeV),
  ].join('');
}

// ══════════════════════════════════════════
// MAIN FETCH
// ══════════════════════════════════════════
let _refreshTimer=null;
let _lastKp = 2; // cached Kp from last fetchAll — shared with Aurora view to avoid duplicate fetch
async function fetchAll(){
  setStatus('loading','Fetching space weather…');
  const [xml,kpRaw,plasma,mag,xray,alerts,noaaSolar]=await Promise.all([
    safeFetch(HAMQSL,'xml'), safeFetch(`${NOAA}/products/noaa-planetary-k-index.json`),
    fetchSolarWind('wind'), fetchSolarWind('mag'),
    safeFetch(`${NOAA}/json/goes/primary/xrays-1-day.json`), safeFetch(`${NOAA}/products/alerts.json`),
    fetchNoaaDailySolar(),
  ]);
  renderSFI(xml,noaaSolar); renderSSN(xml,noaaSolar); renderKP(kpRaw,xml);
  renderXRay(xray); renderAIndex(xml,noaaSolar); renderSolarWind(plasma,mag);
  // Extract current Kp for derived band conditions
  let _liveKp = 2;
  if (kpRaw) {
    try {
      let rows = Array.isArray(kpRaw) ? kpRaw : [];
      if (rows.length && Array.isArray(rows[0]) && isNaN(parseFloat(rows[0][1]))) rows = rows.slice(1);
      if (rows.length && !Array.isArray(rows[0])) rows = rows.map(r=>[r.time_tag||r.time, r.kp_index??r.kp??r.Kp??r.estimated_kp??null]);
      const ext = r => { for (const i of [1,2,3]) { const v=parseFloat(r[i]); if (!isNaN(v)&&v>=0&&v<=9) return v; } return null; };
      const all = rows.map(ext).filter(v => v !== null);
      if (all.length) _liveKp = all[all.length - 1];
    } catch(e) {}
  }
  _lastKp = _liveKp; // cache for Aurora view re-use
  renderBands(xml, noaaSolar, _liveKp); renderVHF(xml, noaaSolar, _liveKp); renderAlerts(alerts);
  const ok=xml||kpRaw||plasma||noaaSolar;
  const srcs=[xml?'HamQSL':null,noaaSolar?'NOAA':null,kpRaw?'Kp':null].filter(Boolean);
  setStatus(ok?'ok':'stale',ok?`Live — ${srcs.join(' + ')} + SWPC`:'Sources unavailable');
  scheduleRefresh();
}
function scheduleRefresh(){if(_refreshTimer)clearTimeout(_refreshTimer);_refreshTimer=setTimeout(fetchAll,S.refresh*60000);}

// ══════════════════════════════════════════
// MAIDENHEAD
// ══════════════════════════════════════════
// The valid 4- or 6-character start of a Maidenhead locator, or null
function normGrid(g){const m=/^([A-R]{2}\d{2})([A-X]{2})?/.exec(String(g??'').trim().toUpperCase());return m?m[1]+(m[2]||''):null;}
function gridToLatLng(g){g=g.toUpperCase();if(g.length<4)return[0,0];const lon0=(g.charCodeAt(0)-65)*20-180,lat0=(g.charCodeAt(1)-65)*10-90,lon1=lon0+parseInt(g[2])*2,lat1=lat0+parseInt(g[3]);if(g.length>=6)return[lat1+(g.charCodeAt(5)-65)*(1/24)+1/48,lon1+(g.charCodeAt(4)-65)*(2/24)+1/24];return[lat1+.5,lon1+1];}
function latLngToGrid(lat,lng,len=4){if(lng<-180||lng>180||lat<-90||lat>90)return'????';const aLng=lng+180,aLat=lat+90;const f1=String.fromCharCode(65+Math.floor(aLng/20)),f2=String.fromCharCode(65+Math.floor(aLat/10)),s1=String(Math.floor((aLng%20)/2)),s2=String(Math.floor(aLat%10));if(len<=4)return f1+f2+s1+s2;const sub1=String.fromCharCode(65+Math.floor(((aLng%20)%2)/(2/24))),sub2=String.fromCharCode(65+Math.floor((aLat%1)/(1/24)));return(f1+f2+s1+s2+sub1+sub2).replace(/^(..)(..)(..)/, (_,a,b,c)=>a.toUpperCase()+b+c);}
function gridBounds(g){g=g.toUpperCase();if(g.length<4)return null;const lon=(g.charCodeAt(0)-65)*20-180+parseInt(g[2])*2,lat=(g.charCodeAt(1)-65)*10-90+parseInt(g[3]);if(g.length>=6){const dlon=(g.charCodeAt(4)-65)*(2/24),dlat=(g.charCodeAt(5)-65)*(1/24);return[[lat+dlat,lon+dlon],[lat+dlat+1/24,lon+dlon+1/12]];}return[[lat,lon],[lat+1,lon+2]];}

// ══════════════════════════════════════════
// GRID MAP
// ══════════════════════════════════════════
let _mapInited=false, _gridLayers={}, _csMarker=null;

let _gridGreyCanvas = null, _gridGreyOn = false;

// World copy offsets — covers ±2 full copies visible at wide zoom levels
const WORLD_COPIES = [-360, 0, 360, 720];

function initMap(){
  if(_mapInited)return; _mapInited=true;

  // Restore last map view from localStorage, fall back to grid or default
  let center, zoom;
  const saved = localStorage.getItem('hfw_mapview');
  if (saved) {
    try {
      const v = JSON.parse(saved);
      center = [v.lat, v.lng];
      zoom   = v.zoom;
    } catch(e) {}
  }
  if (!center) { center = [20, 15]; zoom = 2; }

  const map=L.map('leaflet-map',{center,zoom,minZoom:1,worldCopyJump:true,zoomSnap:0.25,zoomDelta:0.25,wheelPxPerZoomLevel:90}); window._map=map;
  addBasemap(map, 13);
  drawGrid(map);

  // Save map view whenever it changes
  map.on('zoomend moveend', () => {
    clearTimeout(window._gridTimer);
    window._gridTimer = setTimeout(() => drawGrid(map), 200);
    const c = map.getCenter();
    localStorage.setItem('hfw_mapview', JSON.stringify({lat: c.lat, lng: c.lng, zoom: map.getZoom()}));
  });
  map.on('click',e=>{const g4=latLngToGrid(e.latlng.lat,e.latlng.lng,4),g6=latLngToGrid(e.latlng.lat,e.latlng.lng,6);document.getElementById('grid-readout').textContent=`${g4} (${g6}) — ${e.latlng.lat.toFixed(4)}°, ${e.latlng.lng.toFixed(4)}°`;});

  // Greyline canvas overlay on the grid map
  _gridGreyCanvas = document.createElement('canvas');
  Object.assign(_gridGreyCanvas.style,{position:'absolute',top:'0',left:'0',pointerEvents:'none',zIndex:'400'});
  map.getContainer().appendChild(_gridGreyCanvas);
  const resizeGGC=()=>{const s=map.getSize();_gridGreyCanvas.width=s.x;_gridGreyCanvas.height=s.y;if(_gridGreyOn)renderGridGreyCanvas();};
  map.on('resize',resizeGGC);
  let _gridGreyRaf=null;
  const schedGridGrey=()=>{if(!_gridGreyOn)return;if(_gridGreyRaf)return;_gridGreyRaf=requestAnimationFrame(()=>{_gridGreyRaf=null;renderGridGreyCanvas();});};
  map.on('move zoom moveend zoomend',schedGridGrey);
  resizeGGC();

  document.getElementById('chk-greyline').addEventListener('change',e=>{
    _gridGreyOn=e.target.checked;
    if(_gridGreyOn){if(!_greySun)updateGreyline();renderGridGreyCanvas();}
    else{_gridGreyCanvas.getContext('2d').clearRect(0,0,_gridGreyCanvas.width,_gridGreyCanvas.height);}
  });

  ['chk-fields'].forEach(id=>document.getElementById(id).addEventListener('change',()=>drawGrid(map)));

  // Callsign lookup controls
  const csIn=document.getElementById('cs-lookup-in');
  const csBtn=document.getElementById('cs-lookup-btn');
  const csClear=document.getElementById('cs-clear-btn');
  csIn.addEventListener('keyup',e=>{e.target.value=e.target.value.toUpperCase();if(e.key==='Enter')csBtn.click();});
  csBtn.addEventListener('click',()=>lookupCallsign(csIn.value.trim().toUpperCase()));
  csClear.addEventListener('click',clearCallsignPin);
}

// Greyline rendered on the grid map canvas (reuses greySun state)
// renderGridGreyCanvas — passes map/canvas directly, no global mutation
function renderGridGreyCanvas(){
  if(!window._map||!_gridGreyCanvas||!_greySun)return;
  renderGreyCanvas(window._map, _gridGreyCanvas);
}

// ── Callsign Lookup via HamDB ──
async function lookupCallsign(call) {
  if (!call || call.length < 3) return;
  const map = window._map; if (!map) return;

  setCsStatus('loading', `Looking up ${call}…`);

  // HamDB free API — FCC database, no key required, CORS-enabled
  const url = `https://api.hamdb.org/v1/${encodeURIComponent(call)}/json/hf-watch`;
  const data = await safeFetch(url);

  if (!data) { setCsStatus('err', 'Network error — check connection'); return; }

  const rec = data?.hamdb?.callsign;
  const ok  = data?.hamdb?.messages?.status;

  if (!rec || ok === 'NOT_FOUND' || rec.call === 'NOT_FOUND') {
    setCsStatus('err', `${call} not found (US FCC only)`);
    return;
  }

  const lat = parseFloat(rec.lat), lon = parseFloat(rec.lon);
  if (isNaN(lat) || isNaN(lon) || (lat===0 && lon===0)) {
    setCsStatus('err', `${call} found but no coordinates`);
    return;
  }
  track('callsign_lookup'); // count only — never log which callsign was searched

  // Build display name — clubs have name only, individuals have fname + name
  const name = [rec.fname, rec.name].filter(Boolean).join(' ').trim() || rec.call;
  const grid = rec.grid || latLngToGrid(lat, lon, 4);
  const loc  = [rec.addr2, rec.state].filter(Boolean).join(', ').trim();

  // Place / replace pin
  clearCallsignPin(false); // remove old pin without resetting input

  const tAmber    = themeColor('--amber');
  const tAmberDim = themeColor('--amber-dim');
  const tBg2      = themeColor('--bg2');
  const tBg3      = themeColor('--bg3');
  const tText     = themeColor('--text');
  const tTextDim  = themeColor('--text-dim');

  const iconHtml = `
    <div style="
      position:relative;
      display:inline-block;
      transform:translate(-50%, -100%) translateY(-12px);
    ">
      <div style="
        font-family:${themeColor('--font-ui')};
        background:${tBg3};
        border:2px solid ${tAmber};
        box-shadow:0 0 16px ${tAmberDim}80, inset 0 0 8px ${tAmberDim}20;
        padding:8px 14px 10px;
        white-space:nowrap;
        text-align:center;
        min-width:120px;
      ">
        <div style="font-size:22px;font-weight:900;color:${tAmber};letter-spacing:.18em;line-height:1.1;">${esc(rec.call)}</div>
        <div style="font-size:13px;color:${tText};margin-top:4px;font-family:'DM Mono',monospace;letter-spacing:.06em;line-height:1.3;">${esc(name)}</div>
        <div style="font-size:11px;color:${tTextDim};margin-top:3px;font-family:'DM Mono',monospace;letter-spacing:.04em;">${esc(grid)}${loc?' · '+esc(loc):''}</div>
      </div>
      <div style="
        position:absolute;left:50%;transform:translateX(-50%);
        width:0;height:0;
        border-left:8px solid transparent;
        border-right:8px solid transparent;
        border-top:12px solid ${tAmber};
        filter:drop-shadow(0 3px 6px ${tAmberDim}99);
      "></div>
    </div>`;

  _csMarker = L.marker([lat, lon], {
    icon: L.divIcon({ html: iconHtml, iconSize: null, iconAnchor: [0,0], className:'' }),
    zIndexOffset: 1000
  }).addTo(map);

  map.flyTo([lat, lon], 9, { duration: 0.9 });
  document.getElementById('grid-readout').textContent = `${rec.call} — ${name} — ${grid}`;
  setCsStatus('found', `✓ ${rec.call}  ${name}  ${grid}`);
  document.getElementById('cs-clear-btn').style.display = '';
}

function clearCallsignPin(resetInput=true) {
  if (_csMarker && window._map) { window._map.removeLayer(_csMarker); _csMarker=null; }
  if (resetInput) {
    document.getElementById('cs-lookup-in').value = '';
    document.getElementById('cs-clear-btn').style.display = 'none';
    setCsStatus('', '');
    document.getElementById('grid-readout').textContent = 'Click map to identify grid square';
  }
}

function setCsStatus(type, msg) {
  const el = document.getElementById('cs-status');
  el.className = 'cs-status' + (type ? ' '+type : '');
  el.textContent = msg;
}
function drawGrid(map){
  const showF = document.getElementById('chk-fields').checked;
  const showL = showF; // labels follow grid — one checkbox controls both
  const bb = map.getBounds().pad(.3);
  ['fields','squares','labels'].forEach(k=>{if(_gridLayers[k]){map.removeLayer(_gridLayers[k]);_gridLayers[k]=null;}});

  const cLine  = themeColor('--amber');
  const cLabel = themeColor('--amber-dim');

  if(showF){
    const fl=[];
    const lonMin=Math.floor(bb.getWest()/20)*20-20, lonMax=Math.ceil(bb.getEast()/20)*20+20;
    for(let lon=lonMin;lon<=lonMax;lon+=20) fl.push(L.polyline([[-90,lon],[90,lon]],{color:cLine,weight:1.5,opacity:.28}));
    for(let lat=-90;lat<=90;lat+=10) fl.push(L.polyline([[lat,lonMin],[lat,lonMax]],{color:cLine,weight:1.5,opacity:.28}));
    if(showL){
      const cFontUI = themeColor('--font-ui'); // read getComputedStyle once, not per-marker
      for(let lon=lonMin;lon<lonMax;lon+=20) for(let lat=-90;lat<90;lat+=10){
        const clat=lat+5,clon=lon+10;
        if(bb.contains([clat,clon])){
          // Normalize lon to [-180,180) so world-copy labels are always correct
          const normLon = ((((lon + 180) % 360) + 360) % 360) - 180;
          const fi = Math.floor((normLon + 180) / 20);  // 0-17
          const fj = Math.floor((lat   + 90)  / 10);   // 0-17
          fl.push(L.marker([clat,clon],{icon:L.divIcon({html:`<div style="font-family:${cFontUI};font-size:11px;color:${cLabel};opacity:0.75;font-weight:700;pointer-events:none;transform:translate(-50%,-50%)">${String.fromCharCode(65+fi)+String.fromCharCode(65+fj)}</div>`,iconSize:[0,0],className:''})}));
        }
      }
    }
    _gridLayers.fields=L.layerGroup(fl).addTo(map);
  }

  // Sub-grid: 2°×1° Maidenhead squares, one field subdivided into 10×10.
  // Only worth drawing once zoomed in past field-level (else it's thousands
  // of sub-pixel lines); labels wait for an even closer zoom to avoid a wall
  // of text at the point squares first become visible.
  const zoom = map.getZoom();
  if(showF && zoom>=5){
    const sl=[];
    const lonMin=Math.floor(bb.getWest()/2)*2-2, lonMax=Math.ceil(bb.getEast()/2)*2+2;
    const latMin=Math.max(-90,Math.floor(bb.getSouth())-1), latMax=Math.min(90,Math.ceil(bb.getNorth())+1);
    for(let lon=lonMin;lon<=lonMax;lon+=2) sl.push(L.polyline([[latMin,lon],[latMax,lon]],{color:cLine,weight:1,opacity:.16}));
    for(let lat=latMin;lat<=latMax;lat+=1) sl.push(L.polyline([[lat,lonMin],[lat,lonMax]],{color:cLine,weight:1,opacity:.16}));
    if(showL && zoom>=7){
      const cFontUI = themeColor('--font-ui');
      for(let lon=lonMin;lon<lonMax;lon+=2) for(let lat=latMin;lat<latMax;lat+=1){
        const clat=lat+.5, clon=lon+1;
        if(bb.contains([clat,clon])){
          const sq=latLngToGrid(clat,clon,4).slice(2);
          sl.push(L.marker([clat,clon],{icon:L.divIcon({html:`<div style="font-family:${cFontUI};font-size:9px;color:${cLabel};opacity:0.6;font-weight:600;pointer-events:none;transform:translate(-50%,-50%)">${sq}</div>`,iconSize:[0,0],className:''})}));
        }
      }
    }
    _gridLayers.squares=L.layerGroup(sl).addTo(map);
  }
}
function goToGrid(g,animate=true,moveMap=true){
  const map=window._map; if(!map)return;
  g=g.toUpperCase().trim(); const center=gridToLatLng(g),zoom=g.length>=6?11:8;
  if(moveMap){if(animate)map.flyTo(center,zoom,{duration:.8});else map.setView(center,zoom);}
  if(_gridLayers.hl)map.removeLayer(_gridLayers.hl);
  if(_gridLayers.mk)map.removeLayer(_gridLayers.mk);
  const bounds=gridBounds(g);
  // Draw highlight rect and marker on all world copies
  const hlGroup=L.layerGroup(), mkGroup=L.layerGroup();
  WORLD_COPIES.forEach(offset=>{
    if(bounds) hlGroup.addLayer(L.rectangle([[bounds[0][0],bounds[0][1]+offset],[bounds[1][0],bounds[1][1]+offset]],{color:'#ffaa00',weight:2,fillColor:'#ffaa00',fillOpacity:.12,dashArray:'6 3'}));
    const label=(S.callsign?`${S.callsign} `:'')+g;
    const mc = themeColor('--amber-bright');
    const mb = themeColor('--bg2');
    const mb2 = themeColor('--border-lit');
    mkGroup.addLayer(L.marker([center[0],center[1]+offset],{icon:L.divIcon({html:`<div style="font-family:${themeColor("--font-ui")};font-size:11px;font-weight:700;color:${mc};white-space:nowrap;background:${mb};padding:2px 7px;border:1px solid ${mb2};display:inline-block;transform:translate(-50%,-100%) translateY(-6px)">${esc(label)}</div>`,iconSize:null,iconAnchor:[0,0],className:''})}));
  });
  _gridLayers.hl=hlGroup.addTo(map);
  _gridLayers.mk=mkGroup.addTo(map);
  document.getElementById('grid-readout').textContent=`QTH: ${g} — ${center[0].toFixed(4)}°N, ${center[1].toFixed(4)}°E`;
}

// ══════════════════════════════════════════
// SOLAR POSITION
// ══════════════════════════════════════════
function getSunPosition(now){const n=(now.getTime()-Date.UTC(2000,0,1,12))/86400000,L=(280.460+0.9856474*n)%360,g=((357.528+0.9856003*n)%360)*Math.PI/180,lam=(L+1.915*Math.sin(g)+0.020*Math.sin(2*g))*Math.PI/180,eps=(23.439-0.0000004*n)*Math.PI/180,dec=Math.asin(Math.sin(eps)*Math.sin(lam)),ra=Math.atan2(Math.cos(eps)*Math.sin(lam),Math.cos(lam)),gmst=((280.46061837+360.98564736629*n)%360+360)%360,gha=gmst-ra*180/Math.PI,lon=((-gha%360)+360+180)%360-180;return{lat:dec*180/Math.PI,lon};}
function computeTerminator(sunLat,sunLon){
  // Built from the subsolar point's unit vector + an orthonormal basis of the
  // plane perpendicular to it, walked at a constant angular step around the
  // 3D great circle (this avoids the old atan2(sin(th)*dec, -dec*sin(latR))
  // formula, whose args both shrink toward zero at th≈0/180° when dec≈0).
  //
  // Near the equinoxes the terminator passes within a fraction of a degree of
  // both poles, and Mercator longitude compresses arc-length badly up there
  // (dLon ≈ dArc / cos(lat)) — so a fixed 1°-of-arc step, fine everywhere
  // else, turns into a 40-90° longitude jump right at the pole crossing.
  // Leaflet still has to draw a straight chord between those two samples,
  // which is what reads as the greyline "squaring off" near the poles at the
  // equinoxes. Fix: shrink the step adaptively as cos(lat)→0 so the drawn
  // longitude delta stays capped everywhere, seasons included.
  const slr=sunLat*Math.PI/180, slo=sunLon*Math.PI/180;
  const Sx=Math.cos(slr)*Math.cos(slo), Sy=Math.cos(slr)*Math.sin(slo), Sz=Math.sin(slr);
  // U = north-pole axis (0,0,1) × S, normalized — spans the plane ⟂ S
  let Ux=-Sy, Uy=Sx, Uz=0;
  const Ulen=Math.hypot(Ux,Uy,Uz) || 1;
  Ux/=Ulen; Uy/=Ulen; Uz/=Ulen;
  // V completes the right-handed basis: V = S × U
  const Vx=Sy*Uz-Sz*Uy, Vy=Sz*Ux-Sx*Uz, Vz=Sx*Uy-Sy*Ux;
  const pointAt=(thDeg)=>{
    const th=thDeg*Math.PI/180, c=Math.cos(th), s=Math.sin(th);
    const x=c*Ux+s*Vx, y=c*Uy+s*Vy, z=c*Uz+s*Vz;
    return [Math.asin(z)*180/Math.PI, Math.atan2(y,x)*180/Math.PI];
  };

  const MAX_LON_STEP = 1; // ° — cap on longitude change between consecutive samples
  const pts=[]; let thDeg=0;
  while(thDeg<360-1e-9){
    const p=pointAt(thDeg); pts.push(p);
    const cosLat=Math.max(1e-5, Math.abs(Math.cos(p[0]*Math.PI/180)));
    thDeg=Math.min(360, thDeg + Math.max(0.002, Math.min(1, MAX_LON_STEP*cosLat)));
  }
  pts.push(pointAt(360));
  // Make consecutive longitudes continuous — eliminates the wrap-around horizontal line
  for(let i=1;i<pts.length;i++){
    while(pts[i][1]-pts[i-1][1]> 180) pts[i][1]-=360;
    while(pts[i][1]-pts[i-1][1]<-180) pts[i][1]+=360;
  }
  // Normalise start point to [-180,180] so world-copy offsets are predictable
  const shift=Math.round(pts[0][1]/360)*360;
  pts.forEach(p=>p[1]-=shift);
  return pts;
}

// ══════════════════════════════════════════
// GREYLINE MAP
// ══════════════════════════════════════════
let _greySun=null,_greyTick=0;
function updateGreyline(){_greySun=getSunPosition(new Date());if(_gridGreyOn)renderGridGreyCanvas();_greyTick=0;}
function renderGreyCanvas(targetMap, targetCanvas){
  const map    = targetMap;
  const canvas = targetCanvas;
  if(!map||!canvas||!_greySun)return;
  const ctx=canvas.getContext('2d'),W=canvas.width,H=canvas.height;if(!W||!H)return;
  ctx.clearRect(0,0,W,H);
  const slr=_greySun.lat*Math.PI/180,sunLonR=_greySun.lon*Math.PI/180;

  // ── Cache ALL theme color reads before any pixel work ──────────────────
  // getComputedStyle can trigger style recalculation — call it once, not per-render-section
  const _hexCol   = themeColor('--amber')       || '#d8d8d8';
  const _tAmber   = _hexCol;
  const _tBright  = themeColor('--amber-bright')|| _hexCol;
  const _r=parseInt(_hexCol.slice(1,3),16), _g=parseInt(_hexCol.slice(3,5),16), _b=parseInt(_hexCol.slice(5,7),16);

  // ── Mercator math — replace per-row containerPointToLatLng ─────────────
  // Old code: map.containerPointToLatLng([0, y]) called once per row (H Leaflet API
  // calls per frame, each allocating Point objects — 1000+ calls on a 1080p screen).
  // Instead: derive worldPixel coords from center+zoom and apply Mercator inverse directly.
  const zoom   = map.getZoom();
  const size   = 256 * Math.pow(2, zoom);      // world height in pixels at this zoom
  let centerPx; try{ centerPx=map.project(map.getCenter()); }catch(e){return;}
  const topWorldY  = centerPx.y - H / 2;       // world-pixel Y of canvas top row
  const leftWorldX = centerPx.x - W / 2;       // world-pixel X of canvas left col

  // Longitude at left edge + per-pixel delta (linear in Mercator)
  const lngStartR = ((leftWorldX / size) * 2 * Math.PI) - Math.PI;
  const lngPerPxR = (2 * Math.PI) / size;
  const cosD=Math.cos(lngPerPxR), sinD=Math.sin(lngPerPxR);

  const imgData=ctx.createImageData(W,H);const data=imgData.data;

  for(let y=0;y<H;y++){
    // Pure Mercator inverse — zero Leaflet API calls, zero allocations
    const n = Math.PI - (2 * Math.PI * (topWorldY + y)) / size;
    const latR = Math.atan(Math.sinh(n));       // atan(sinh) is Mercator inverse identity

    const A=Math.sin(latR)*Math.sin(slr), B=Math.cos(latR)*Math.cos(slr);
    const a0=lngStartR-sunLonR; let ca=Math.cos(a0),sa=Math.sin(a0);
    for(let x=0;x<W;x++){const se=A+B*ca,i=(y*W+x)*4;
      if(se<-0.08){const d=Math.min(1,(-se-.08)*3.5);data[i]=0;data[i+1]=8;data[i+2]=28;data[i+3]=Math.round(95*d);}
      else if(se<0.08){const t=(0.08-se)/.16;data[i]=Math.round(_r*t*.28);data[i+1]=Math.round(_g*t*.28);data[i+2]=Math.round(_b*t*.28);data[i+3]=Math.round(65*t);}
      const nca=ca*cosD-sa*sinD;sa=sa*cosD+ca*sinD;ca=nca;
    }
  }
  ctx.putImageData(imgData,0,0);

  // Draw terminator on all world copies
  const term=computeTerminator(_greySun.lat,_greySun.lon);
  ctx.save();
  ctx.strokeStyle=_tAmber;ctx.lineWidth=1.5;
  ctx.shadowBlur=8;ctx.shadowColor=_tBright;
  for(const offset of [-360,0,360,720]){
    ctx.beginPath();let started=false;
    for(const [lat,lon] of term){
      let pt;try{pt=map.latLngToContainerPoint([lat,lon+offset]);}catch(e){continue;}
      if(!started){ctx.moveTo(pt.x,pt.y);started=true;}else ctx.lineTo(pt.x,pt.y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// ══════════════════════════════════════════
// AURORA  (NOAA polar images)
// ══════════════════════════════════════════
const AURORA_N='https://services.swpc.noaa.gov/images/aurora-forecast-northern-hemisphere.jpg';
const AURORA_S='https://services.swpc.noaa.gov/images/aurora-forecast-southern-hemisphere.jpg';
let _auroraAutoTimer=null,_auroraInited=false;
function initAuroraView(){
  refreshAuroraImages();updateAuroraInfo();
  if(!_auroraInited){_auroraInited=true;_auroraAutoTimer=setInterval(()=>{refreshAuroraImages();updateAuroraInfo();},600000);document.getElementById('aurora-refresh').addEventListener('click',()=>{refreshAuroraImages();updateAuroraInfo();});}
}
function refreshAuroraImages(){
  const ts=Date.now(),n=document.getElementById('aurora-north'),s=document.getElementById('aurora-south');
  if(n){n.style.opacity='.4';n.src=`${AURORA_N}?t=${ts}`;n.onload=()=>n.style.opacity='1';}
  if(s){s.style.opacity='.4';s.src=`${AURORA_S}?t=${ts}`;s.onload=()=>s.style.opacity='1';}
  const el=document.getElementById('aurora-ts');if(el){const now=new Date();el.textContent=`NOAA OVATION · ${String(now.getUTCHours()).padStart(2,'0')}:${String(now.getUTCMinutes()).padStart(2,'0')} UTC`;}
}
function updateAuroraInfo(){
  // Reuse Kp cached by fetchAll — eliminates a duplicate NOAA network request
  const kp = _lastKp;
  const c=kp<3?'var(--green)':kp<5?'var(--yellow)':'var(--red)';
  const kpEl=document.getElementById('aurora-kp-display'),stEl=document.getElementById('aurora-storm'),vEl=document.getElementById('aurora-vis');
  if(!kpEl)return; kpEl.textContent=`Kp  ${kp.toFixed(1)}`;kpEl.style.color=c;
  stEl.textContent=kp>=5?`G${Math.min(5,Math.floor(kp-4)+1)} Storm`:kp>=4?'Active':kp>=2?'Unsettled':'Quiet';stEl.style.color=c;
  if(S.grid&&vEl){const qLat=Math.abs(gridToLatLng(S.grid)[0]),boundary=Math.max(40,66.5-kp*2.5);if(qLat>=boundary){vEl.textContent=`☑ Aurora possible at ${S.grid}`;vEl.style.color='var(--green)';}else{vEl.textContent=`${S.grid} needs Kp ≥ ${Math.ceil((66.5-qLat)/2.5)}`;vEl.style.color='var(--text-dim)';}}
}

// ══════════════════════════════════════════
// SOLAR IMAGES  (SDO/NASA — updates ~15 min)
// ══════════════════════════════════════════
const SOLAR_IMGS = [
  { id:'sol-193', url:'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_0193.jpg' },
  { id:'sol-304', url:'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_0304.jpg' },
  { id:'sol-171', url:'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_0171.jpg' },
  { id:'sol-hmi', url:'https://sdo.gsfc.nasa.gov/assets/img/latest/latest_1024_HMIIC.jpg' },
];
let _solarInited=false, _solarAutoTimer=null;

function initSolarView(){
  refreshSolarImages();
  if(!_solarInited){
    _solarInited=true;
    _solarAutoTimer=setInterval(refreshSolarImages,900000); // refresh every 15 min
    document.getElementById('solar-refresh').addEventListener('click',refreshSolarImages);
  }
}

function refreshSolarImages(){
  const ts=Date.now();
  SOLAR_IMGS.forEach(({id,url})=>{
    const img=document.getElementById(id); if(!img)return;
    img.style.opacity='.4';
    img.src=`${url}?t=${ts}`;
    img.onload=()=>img.style.opacity='1';
  });
  const el=document.getElementById('solar-ts');
  if(el){const now=new Date();el.textContent=`SDO/NASA · ${String(now.getUTCHours()).padStart(2,'0')}:${String(now.getUTCMinutes()).padStart(2,'0')} UTC`;}
}

// ══════════════════════════════════════════
// WEATHER  (RainViewer Radar + OpenWeatherMap Overlays)
// ══════════════════════════════════════════
let _wxMap=null, _wxLayer=null, _wxInited=false, _wxMode='radar';

// OpenWeatherMap tiles routed through start.py proxy to avoid CORS
// start.py /owm/ endpoint forwards to tile.openweathermap.org
const OWM_URL = '/owm/{layer}/{z}/{x}/{y}.png?appid={key}';

const WX_MODES = {
  radar:  { label: 'RainViewer Radar',   type: 'rainviewer' },
  clouds: { label: 'OWM Cloud Cover',    type: 'owm', layer: 'clouds_new',       opacity: 0.70 },
  wind:   { label: 'OWM Wind Speed',     type: 'owm', layer: 'wind_new',         opacity: 0.75 },
  temp:   { label: 'OWM Temperature',    type: 'owm', layer: 'temp_new',         opacity: 0.65 },
  precip: { label: 'OWM Precipitation',  type: 'owm', layer: 'precipitation_new',opacity: 0.75 },
};

// ── BASEMAP ────────────────────────────────────────────────────────────────
// CARTO now watermarks keyless tiles ("API KEY REQUIRED"), so use Esri's
// keyless dark gray canvas (base + labels). If Esri tiles keep failing,
// fall back to standard OpenStreetMap tiles darkened with a CSS filter.
function addBasemap(map, maxZoom){
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
  const opts = {maxZoom, maxNativeZoom:16};
  const base = L.tileLayer(ESRI+'World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    {...opts, attribution:'Tiles © Esri — Esri, HERE, Garmin, © OpenStreetMap contributors'}).addTo(map);
  if (!map.getPane('labels')) {
    const p = map.createPane('labels');
    p.style.zIndex = 350;            // above tiles/radar, below DX lines & markers
    p.style.pointerEvents = 'none';
  }
  const labels = L.tileLayer(ESRI+'World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    {...opts, pane:'labels', opacity:0.8}).addTo(map);

  let errors = 0, switched = false;
  base.on('tileerror', () => {
    if (switched || ++errors < 6) return;
    switched = true;
    map.removeLayer(base); map.removeLayer(labels);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {maxZoom, maxNativeZoom:19, className:'osm-dark',
       attribution:'© OpenStreetMap contributors'}).addTo(map);
    console.warn('HF-WATCH: Esri basemap unavailable, using OpenStreetMap');
  });
}

async function initWeatherMap(){
  if(_wxInited)return; _wxInited=true;
  const center = S.grid ? gridToLatLng(S.grid) : [48,-116];
  _wxMap = L.map('wx-map', {center, zoom:5, minZoom:1, zoomSnap:0.25, zoomDelta:0.25, wheelPxPerZoomLevel:90});
  addBasemap(_wxMap, 16);

  document.querySelectorAll('.wx-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.wx-mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      setWxMode(btn.dataset.mode);
    });
  });

  // Usually radar, but a reload after an update can restore another mode
  document.querySelectorAll('.wx-mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === _wxMode));
  setWxMode(_wxMode);
}

// Fetch and display the most recent RainViewer radar snapshot (no animation)
async function loadRadarTile(){
  const lbl = document.getElementById('wx-source-label');
  const data = await safeFetch('https://api.rainviewer.com/public/weather-maps.json');
  if(!data){ if(lbl) lbl.textContent = 'Radar unavailable'; return; }
  const past = data.radar?.past || [];
  if(!past.length){ if(lbl) lbl.textContent = 'Radar unavailable'; return; }
  const frame = past[past.length - 1];
  const host  = data.host || 'https://tilecache.rainviewer.com';
  const t = new Date(frame.time * 1000);
  const timeStr = `${String(t.getUTCHours()).padStart(2,'0')}:${String(t.getUTCMinutes()).padStart(2,'0')} UTC`;
  if(_wxLayer) _wxMap.removeLayer(_wxLayer);
  _wxLayer = L.tileLayer(
    `${host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`,
    // RainViewer has no tiles past zoom 7 — enlarge those instead
    {tileSize:256, maxNativeZoom:7, maxZoom:16, opacity:0.72, attribution:'RainViewer', zIndex:2}
  ).addTo(_wxMap);
  if(lbl) lbl.textContent = `RainViewer — ${timeStr}`;
}

function setWxMode(mode){
  _wxMode = mode;
  if(_wxLayer){ _wxMap.removeLayer(_wxLayer); _wxLayer = null; }

  const cfg = WX_MODES[mode];
  const lbl = document.getElementById('wx-source-label');

  if(cfg.type === 'owm'){
    const key = S.owmKey || '';
    if(!key){
      if(lbl) lbl.innerHTML = `<span style="color:var(--red)">OWM key required — add in ⚙ Settings</span>`;
      return;
    }
    if(lbl) lbl.textContent = cfg.label;
    const url = OWM_URL.replace('{layer}', cfg.layer).replace('{key}', key);
    _wxLayer = L.tileLayer(url.replace(/{z}/g,'{z}').replace(/{x}/g,'{x}').replace(/{y}/g,'{y}'),
      {tileSize:256, opacity: cfg.opacity, attribution:'OpenWeatherMap', zIndex:2}
    ).addTo(_wxMap);
  } else {
    loadRadarTile();
  }
}

// ══════════════════════════════════════════
// DX CLUSTER
// ══════════════════════════════════════════

// Band config — color, label, default state
const DX_BANDS = {
  '160':{ label:'160m', color:'#cc2200' },
  '80': { label:'80m',  color:'#ff6600' },
  '60': { label:'60m',  color:'#cc9900' },
  '40': { label:'40m',  color:'#ffdd00' },
  '30': { label:'30m',  color:'#88dd00' },
  '20': { label:'20m',  color:'#00ddaa' },
  '17': { label:'17m',  color:'#00aaff' },
  '15': { label:'15m',  color:'#4477ff' },
  '12': { label:'12m',  color:'#aa44ff' },
  '10': { label:'10m',  color:'#ff44cc' },
  '6':  { label:'6m',   color:'#ff2288' },
};
const DX_DEFAULT_ON = new Set(['80','40','20','10']);

// Load saved band prefs or use defaults
function dxLoadBandPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem('hfw_dx_bands') || 'null');
    if (saved && typeof saved === 'object') return new Set(Object.keys(saved).filter(k=>saved[k]));
  } catch(e) {}
  return new Set(DX_DEFAULT_ON);
}
function dxSaveBandPrefs(activeSet) {
  const obj = {};
  Object.keys(DX_BANDS).forEach(b => obj[b] = activeSet.has(b));
  localStorage.setItem('hfw_dx_bands', JSON.stringify(obj));
}

let _dxActive = false;           // master on/off
let _dxBandsOn = dxLoadBandPrefs();
let _dxModeFilter = 'all';       // mode filter: 'all' | 'ssb' | 'cw' | 'digi'
let _dxCanvas = [];              // [{spot, group, band, addedAt, key, fading}]
let _dxTimer = null;             // refresh countdown timer
let _dxTick = 0;
let _dxOpenPopup = null;         // currently visible label marker

const DX_LIFETIME_MS = 3 * 60 * 1000;
const DX_FADE_MS     = 3000;           // 3-second fade-out
const DX_MAX_SPOTS   = 50;             // max spots shown at once
const DX_MAX_STORED  = 200;            // kept in memory so filter changes show right away

// ── DXCC Prefix → [lat, lon]  (longest-first for correct matching) ──
const DXCC_PREFIXES = [
  // Special / long prefixes first
  ['KH6',21.3,-157.8],['KH7',21.3,-157.8],['KH0',15.2,145.7],
  ['KL7',64.2,-153.0],['KP4',18.2,-66.5], ['KP2',18.3,-64.9],
  ['KG4',20.0,-75.1], ['VP9',32.3,-64.8], ['VP2M',16.7,-62.2],
  ['VP2E',17.1,-61.8],['VP2V',18.4,-64.6],['VK9',14.2,144.7],
  ['VK0',53.1,73.5],  ['ZL8',-29.0,-177.9],['ZL9',-46.9,168.0],
  ['UA9',58.0,68.0],  ['UA0',52.0,104.0], ['RA9',58.0,68.0],
  ['RA0',52.0,104.0], ['OH0',60.2,20.0],  ['OJ0',60.3,19.1],
  ['EA8',28.3,-15.4], ['EA9',35.9,-5.3],  ['IG9',35.7,12.7],
  ['IS0',39.9,9.1],   ['IT9',37.5,14.0],  ['JD1',27.1,142.2],
  ['JW',78.0,15.0],   ['JX',71.0,-8.0],   ['TF',65.0,-18.0],
  ['OX',70.0,-45.0],  ['OY',62.0,-7.0],   ['TJ',4.0,12.0],
  ['ZD7',-15.9,-5.7], ['ZD8',-7.9,-14.4], ['ZD9',-37.1,-12.3],
  ['C2',0.5,166.9],   ['T8',7.3,134.5],   ['V6',6.9,158.2],
  ['YB',0.0,110.0],   ['9M2',5.0,117.0],  ['9M6',5.0,117.0],
  ['VS6',22.3,114.2], ['VU7',10.0,72.8],  ['A5',27.5,90.4],
  ['S2',23.7,90.4],   ['XU',12.6,104.9],  ['XW',18.0,103.0],
  ['XV',16.0,106.0],  ['XZ',19.8,96.2],
  // Standard 2-char prefixes
  ['4X',31.5,35.0],   ['4Z',31.5,35.0],   ['4U1',48.2,16.4],
  ['5B',35.0,33.0],   ['5N',10.0,8.0],    ['5R',-20.0,47.0],
  ['5T',18.0,-16.0],  ['5U',14.0,8.0],    ['5W',-13.8,-172.0],
  ['5X',1.0,32.0],    ['5Z',1.0,38.0],    ['6W',14.0,-14.0],
  ['6Y',18.0,-77.0],  ['7Q',-14.0,34.0],  ['7X',28.0,3.0],
  ['7Z',24.0,45.0],   ['8P',13.2,-59.5],  ['8R',5.0,-59.0],
  ['9A',45.0,16.0],   ['9G',8.0,-1.0],    ['9H',35.9,14.5],
  ['9J',-15.0,28.0],  ['9K',29.5,48.0],   ['9L',8.5,-11.8],
  ['9Q',-4.0,22.0],   ['9U',-3.0,30.0],   ['9V',1.4,103.8],
  ['9X',-2.0,30.0],   ['9Y',10.5,-61.4],
  ['A4',23.6,58.6],   ['A6',24.5,54.5],   ['A7',25.3,51.5],
  ['A9',26.0,50.5],   ['AP',30.0,70.0],   ['BV',24.0,121.0],
  ['BY',35.0,105.0],  ['C3',42.5,1.5],    ['C6',25.0,-77.0],
  ['CE',-30.0,-71.0], ['CM',22.0,-79.5],  ['CN',32.0,-6.0],
  ['CP',-17.0,-65.0], ['CT',39.5,-8.0],   ['CT3',32.8,-17.0],
  ['CU',37.7,-25.7],  ['CX',-33.0,-56.0], ['CY0',43.7,-60.0],
  ['D2',-12.0,18.0],  ['D4',16.0,-24.0],  ['D6',-12.1,44.3],
  ['DL',51.0,10.0],   ['DU',12.0,122.0],  ['E4',31.9,35.2],
  ['E5',-21.2,-159.8],['EA',40.0,-4.0],   ['EI',53.0,-8.0],
  ['EK',40.0,45.0],   ['EL',6.0,-10.0],   ['EP',33.0,54.0],
  ['ER',47.0,29.0],   ['ES',59.0,25.0],   ['ET',10.0,38.0],
  ['EU',53.0,28.0],   ['EW',53.0,28.0],   ['EX',41.0,75.0],
  ['EY',39.0,71.0],   ['EZ',38.0,58.0],   ['F',46.0,2.0],
  ['FK',-21.5,165.5],  ['FM',14.6,-61.0],  ['FO',-17.5,-149.5],
  ['FP',46.8,-56.2],  ['FR',-21.1,55.5],  ['FW',-14.3,-178.1],
  ['FY',4.0,-53.0],   ['G',52.0,-1.0],    ['GD',54.2,-4.5],
  ['GI',54.7,-6.2],   ['GJ',49.2,-2.1],   ['GM',57.0,-4.0],
  ['GU',49.5,-2.6],   ['GW',52.0,-3.5],   ['H4',-9.6,160.2],
  ['HA',47.0,19.0],   ['HB',47.0,8.0],    ['HB0',47.1,9.5],
  ['HC',-2.0,-77.5],  ['HH',19.0,-73.0],  ['HI',19.0,-70.7],
  ['HK',4.0,-74.0],   ['HL',37.0,127.5],  ['HO',9.0,-80.0],
  ['HP',9.0,-80.0],   ['HR',15.0,-87.0],  ['HS',15.0,100.0],
  ['HV',41.9,12.5],   ['HZ',24.0,45.0],   ['I',42.0,12.0],
  ['IS0',40.0,9.0],   ['J2',11.5,43.1],   ['J3',12.1,-61.7],
  ['J5',12.0,-15.0],  ['J6',13.9,-60.9],  ['J7',15.3,-61.4],
  ['J8',13.2,-61.2],  ['JA',36.0,138.0],  ['JT',47.0,104.0],
  ['JW',78.0,15.0],   ['JY',31.0,36.0],   ['K',37.0,-95.0],
  ['KG4',20.0,-75.1], ['KH',21.0,-157.0],
  ['LA',62.0,10.0],   ['LU',-34.0,-64.0], ['LX',49.8,6.1],
  ['LY',56.0,24.0],   ['LZ',43.0,25.0],
  ['M',52.0,-1.0],    ['MD',54.2,-4.5],   ['MI',54.7,-6.2],
  ['MM',57.0,-4.0],   ['MT',58.0,-6.5],   ['MW',52.0,-3.5],
  ['N',37.0,-95.0],
  ['OA',-10.0,-76.0], ['OD',33.9,35.5],   ['OE',47.0,14.0],
  ['OH',62.0,26.0],   ['OK',50.0,15.0],   ['OM',49.0,19.0],
  ['ON',51.0,4.0],    ['OX',70.0,-45.0],  ['OY',62.0,-7.0],
  ['OZ',56.0,10.0],
  ['P2',-6.0,147.0],  ['P4',12.5,-70.0],  ['PA',52.0,5.0],
  ['PJ2',12.2,-69.0], ['PJ4',12.2,-68.3], ['PY',-10.0,-55.0],
  ['PZ',4.0,-56.0],   ['R',55.0,40.0],
  ['S0',26.0,-13.0],  ['S2',23.7,90.4],   ['S5',46.0,15.0],
  ['S7',-4.7,55.5],   ['S9',0.3,6.7],     ['SM',60.0,15.0],
  ['SP',52.0,20.0],   ['ST',15.0,32.0],   ['SU',26.0,30.0],
  ['SV',38.0,24.0],   ['SX',38.0,24.0],
  ['T2',-8.0,178.0],  ['T30',1.4,173.0],  ['T31',-2.7,-171.7],
  ['T32',2.0,-157.5], ['T33',3.9,159.6],  ['T5',5.0,46.0],
  ['T7',43.9,12.5],   ['T9',44.0,17.0],   ['TA',39.0,35.0],
  ['TF',65.0,-18.0],  ['TG',15.0,-90.0],  ['TI',10.0,-84.0],
  ['TJ',4.0,12.0],    ['TK',42.0,9.0],    ['TL',7.0,20.0],
  ['TN',-1.0,15.0],   ['TR',-1.0,12.0],   ['TT',15.0,19.0],
  ['TU',7.5,-5.5],    ['TY',10.0,2.0],    ['TZ',13.0,-6.0],
  ['UA',55.0,40.0],   ['UK',41.0,64.0],   ['UN',50.0,68.0],
  ['UR',49.0,32.0],   ['UT',49.0,32.0],   ['UY',49.0,32.0],
  ['V2',17.1,-61.8],  ['V3',17.2,-88.8],  ['V4',17.4,-62.8],
  ['V5',-22.0,17.0],  ['V7',7.1,171.4],   ['V8',4.9,115.0],
  ['VE',56.0,-96.0],  ['VK',-25.0,135.0], ['VK9',14.2,144.7],
  ['VP8',-51.7,-59.5],['VP9',32.3,-64.8], ['VQ9',-7.3,72.4],
  ['VR',22.3,114.2],  ['VU',22.0,78.0],
  ['W',37.0,-95.0],
  ['XE',23.0,-102.0], ['XT',12.0,-2.0],   ['XU',12.6,104.9],
  ['YA',33.0,65.0],   ['YB',0.0,110.0],   ['YI',33.0,44.0],
  ['YJ',-17.7,168.3], ['YK',35.0,38.0],   ['YL',57.0,25.0],
  ['YN',12.0,-85.0],  ['YO',46.0,25.0],   ['YS',14.0,-89.0],
  ['YT',44.0,21.0],   ['YU',44.0,21.0],   ['YV',8.0,-66.0],
  ['Z2',-19.0,30.0],  ['Z3',41.6,21.7],   ['Z6',42.6,20.9],
  ['ZA',41.0,20.0],   ['ZB',36.1,-5.4],   ['ZC4',35.1,33.4],
  ['ZD7',-15.9,-5.7], ['ZF',19.3,-81.4],  ['ZK3',-9.4,-159.8],
  ['ZL',-41.0,174.0], ['ZP',-23.0,-58.0], ['ZS',-29.0,25.0],
  ['ZW',-10.0,-55.0],
].sort((a,b) => b[0].length - a[0].length); // longest prefix first

function dxCallToLatLon(call) {
  if (!call) return null;
  const c = call.toUpperCase();
  // Strip portable suffix (/P /M /QRP etc)
  const base = c.split('/')[0];
  for (const [pfx, lat, lon] of DXCC_PREFIXES) {
    if (base.startsWith(pfx)) return [lat, lon];
  }
  return null;
}

// Frequency (kHz or MHz) → band key
function dxFreqToBand(freq) {
  let f = parseFloat(freq);
  if (isNaN(f)) return null;
  if (f > 100) f = f / 1000;   // convert kHz → MHz
  if (f >= 1.8  && f <= 2.0)   return '160';
  if (f >= 3.5  && f <= 4.0)   return '80';
  if (f >= 5.33 && f <= 5.41)  return '60';
  if (f >= 7.0  && f <= 7.3)   return '40';
  if (f >= 10.1 && f <= 10.15) return '30';
  if (f >= 14.0 && f <= 14.35) return '20';
  if (f >= 18.0 && f <= 18.17) return '17';
  if (f >= 21.0 && f <= 21.45) return '15';
  if (f >= 24.89&& f <= 24.99) return '12';
  if (f >= 28.0 && f <= 29.7)  return '10';
  if (f >= 50.0 && f <= 54.0)  return '6';
  return null;
}

// Great-circle intermediate points — longitudes normalized for continuous traversal
function gcPoints(lat1,lon1,lat2,lon2,steps=50) {
  const R=Math.PI/180;
  const φ1=lat1*R,λ1=lon1*R,φ2=lat2*R,λ2=lon2*R;
  const dφ=φ2-φ1, dλ=λ2-λ1;
  const a=Math.sin(dφ/2)**2+Math.cos(φ1)*Math.cos(φ2)*Math.sin(dλ/2)**2;
  const d=2*Math.asin(Math.sqrt(a));
  if(d<0.001)return[[lat1,lon1],[lat2,lon2]];
  const pts=[];
  for(let i=0;i<=steps;i++){
    const f=i/steps;
    const A=Math.sin((1-f)*d)/Math.sin(d), B=Math.sin(f*d)/Math.sin(d);
    const x=A*Math.cos(φ1)*Math.cos(λ1)+B*Math.cos(φ2)*Math.cos(λ2);
    const y=A*Math.cos(φ1)*Math.sin(λ1)+B*Math.cos(φ2)*Math.sin(λ2);
    const z=A*Math.sin(φ1)+B*Math.sin(φ2);
    pts.push([Math.atan2(z,Math.sqrt(x*x+y*y))/R, Math.atan2(y,x)/R]);
  }
  // Normalize longitudes to be continuous (no ±180 jumps) so Leaflet renders correctly
  for(let i=1;i<pts.length;i++){
    while(pts[i][1]-pts[i-1][1]>180) pts[i][1]-=360;
    while(pts[i][1]-pts[i-1][1]<-180) pts[i][1]+=360;
  }
  return pts;
}

// SVG triangle marker icon — anchor at visual center so arcs meet the pin center
function dxTriIcon(color, flip=false) {
  const s = 14, h = 7;
  const opacity = flip ? '0.75' : '0.95';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" style="display:block">
    <polygon points="${h},0 ${s},${h} ${h},${s} 0,${h}" fill="${color}" fill-opacity="${opacity}" stroke="rgba(0,0,0,.5)" stroke-width="1.2"/>
  </svg>`;
  return L.divIcon({
    html:       `<div style="line-height:0;font-size:0">${svg}</div>`,
    iconSize:   [s, s],
    iconAnchor: [h, h],
    className:  ''
  });
}

// Build a Leaflet popup label marker
// ── Init band toggle buttons ──
function dxInitPanel() {
  const row = document.getElementById('dx-band-row');
  if (row.children.length) return; // already built
  Object.entries(DX_BANDS).forEach(([band, cfg]) => {
    const btn = document.createElement('button');
    btn.className = 'dx-band-btn' + (_dxBandsOn.has(band) ? ' on' : '');
    btn.textContent = cfg.label;
    btn.style.color = cfg.color;
    btn.style.borderColor = cfg.color;
    btn.dataset.band = band;
    btn.addEventListener('click', () => {
      if (_dxBandsOn.has(band)) _dxBandsOn.delete(band);
      else _dxBandsOn.add(band);
      btn.classList.toggle('on', _dxBandsOn.has(band));
      dxSaveBandPrefs(_dxBandsOn);
      dxUpdateVisible();
      track('band_filter', band);
    });
    row.appendChild(btn);
  });
}

// ── Toggle master DX on/off ──
function dxToggle() {
  _dxActive = !_dxActive;
  const liveBtn   = document.getElementById('dx-live-btn');
  const bandRow   = document.getElementById('dx-band-row');
  const modeFilter = document.getElementById('dx-mode-filter');

  liveBtn.classList.toggle('active', _dxActive);
  bandRow.style.display    = _dxActive ? 'flex'   : 'none';
  modeFilter.style.display = _dxActive ? 'inline-block' : 'none';

  if (_dxActive) {
    dxInitPanel();
    dxFetch();
    _dxTick = S.dxRefresh;
    _dxTimer = setInterval(dxTick, 1000);
    // Register map click-to-dismiss once per activation — not on every fetch
    const map = window._map;
    if (map) {
      if (window._dxMapClickHandler) map.off('click', window._dxMapClickHandler);
      window._dxMapClickHandler = () => {
        if (_dxOpenPopup) { map.removeLayer(_dxOpenPopup); _dxOpenPopup = null; }
      };
      map.on('click', window._dxMapClickHandler);
    }
  } else {
    clearInterval(_dxTimer); _dxTimer = null;
    dxClearCanvas();
    // Reset mode filter
    _dxModeFilter = 'all';
    modeFilter.value = 'all';
  }
}

function dxTick() {
  _dxTick--;
  if (_dxTick <= 0) { dxFetch(); _dxTick = S.dxRefresh; }
}

// ── Fetch spots via local Python proxy (no CORS issues) ──
async function dxFetch() {
  let spots = null;
  let errMsg = '';

  try {
    const r = await fetch('/spots', { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    if (data && data.error) {
      errMsg = data.error;
    } else {
      spots = Array.isArray(data) ? data : [];
    }
  } catch(e) {
    errMsg = `Proxy error: ${e.message} — is start.py running?`;
  }

  if (!spots || !spots.length) { return; }

  dxMergeSpots(spots.filter(s => s.de && s.dx));
}

// ── Spot key for deduplication ──
function dxSpotKey(spot) {
  return `${spot.de}|${spot.dx}|${Math.round(parseFloat(spot.freq))}`;
}

// ── Mode inference (API sends no mode field; infer from comment + frequency) ──
function dxInferMode(spot) {
  const c = (spot.comment || '').toUpperCase();
  const f = parseFloat(spot.freq) || 0;
  const fMHz = f > 100 ? f / 1000 : f;

  if (/\bFT8\b|\bFT4\b|\bJS8\b|\bPSK\b|\bRTTY\b|\bJT65\b|\bJT9\b|\bWSPR\b|\bMFSK\b|\bOLIVIA\b|\bTHOR\b|\bDIGI\b|\bDATA\b/.test(c)) return 'digi';
  if (/\bSSB\b|\bLSB\b|\bUSB\b|\bPHONE\b|\bAM\b|\bFM\b/.test(c)) return 'ssb';
  if (/\bCW\b/.test(c)) return 'cw';

  if ((fMHz >= 1.8    && fMHz <= 1.84)   || (fMHz >= 3.5    && fMHz <= 3.6)    ||
      (fMHz >= 7.0    && fMHz <= 7.04)   || (fMHz >= 10.1   && fMHz <= 10.13)  ||
      (fMHz >= 14.0   && fMHz <= 14.07)  || (fMHz >= 18.068 && fMHz <= 18.095) ||
      (fMHz >= 21.0   && fMHz <= 21.07)  || (fMHz >= 24.89  && fMHz <= 24.915) ||
      (fMHz >= 28.0   && fMHz <= 28.07)  || (fMHz >= 50.0   && fMHz <= 50.1))   return 'cw';

  if ((fMHz >= 1.84   && fMHz <= 1.843)  || (fMHz >= 3.568  && fMHz <= 3.6)    ||
      (fMHz >= 7.04   && fMHz <= 7.074)  || (fMHz >= 10.13  && fMHz <= 10.15)  ||
      (fMHz >= 14.07  && fMHz <= 14.1)   || (fMHz >= 18.1   && fMHz <= 18.109) ||
      (fMHz >= 21.07  && fMHz <= 21.12)  || (fMHz >= 24.915 && fMHz <= 24.925) ||
      (fMHz >= 28.07  && fMHz <= 28.19))  return 'digi';

  return 'ssb';
}

function dxModeMatch(spot) {
  if (_dxModeFilter === 'all') return true;
  return dxInferMode(spot) === _dxModeFilter;
}

// ── Fade out and remove a canvas entry ──
function dxFadeEntry(entry) {
  if (entry.fading) return;
  entry.fading = true;
  const map = window._map;
  // Fade all SVG paths and marker elements
  entry.group.eachLayer(layer => {
    const el = layer.getElement ? layer.getElement() : null;
    if (el) { el.style.transition = `opacity ${DX_FADE_MS}ms ease`; el.style.opacity = '0'; }
  });
  setTimeout(() => {
    if (map && map.hasLayer(entry.group)) map.removeLayer(entry.group);
    _dxCanvas = _dxCanvas.filter(e => e !== entry);
  }, DX_FADE_MS);
}

// ── Clear all canvas entries immediately (toggle-off) ──
function dxClearCanvas() {
  const map = window._map;
  _dxCanvas.forEach(e => { if (map && map.hasLayer(e.group)) map.removeLayer(e.group); });
  _dxCanvas = [];
  if (_dxOpenPopup && map) { map.removeLayer(_dxOpenPopup); _dxOpenPopup = null; }
}

// ── Build the map layers for one spot (null if it can't be placed) ──
function dxAddSpot(spot, now) {
  const map = window._map; if (!map) return null;

  let band = dxFreqToBand(spot.freq);
  if (!band && spot.band) band = String(spot.band).replace(/m$/i, '').trim();
  if (!band || !DX_BANDS[band]) return null;

  const deLoc = (spot.de_lat != null && spot.de_lon != null)
    ? [spot.de_lat, spot.de_lon] : dxCallToLatLon(spot.de);
  const dxLoc = (spot.dx_lat != null && spot.dx_lon != null)
    ? [spot.dx_lat, spot.dx_lon] : dxCallToLatLon(spot.dx);
  if (!deLoc || !dxLoc) return null;

  const [deLat, deLon] = deLoc;
  const [dxLat, dxLon] = dxLoc;
  const color = DX_BANDS[band].color;
  const freqMHz = (f => f > 100 ? (f / 1000).toFixed(1) : parseFloat(f).toFixed(1))(spot.freq);

  const baseArc = gcPoints(deLat, deLon, dxLat, dxLon);
  while (baseArc[0][1] >  180) baseArc.forEach(p => p[1] -= 360);
  while (baseArc[0][1] < -180) baseArc.forEach(p => p[1] += 360);

  const group = L.layerGroup();

  const showPopup = (popDxLon) => {
    if (_dxOpenPopup) { map.removeLayer(_dxOpenPopup); _dxOpenPopup = null; }
    const html = `
      <div class="dx-spot-label" style="color:${color};border-color:${color};transform:translate(-50%,-115%)">
        <div class="dx-label-call" style="color:${color}">${esc(spot.dx)}</div>
        <div class="dx-label-info">${freqMHz} MHz &nbsp; de ${esc(spot.de)} &nbsp; ${esc((spot.time || '').substring(0, 12))}</div>
      </div>`;
    _dxOpenPopup = L.marker([dxLat, popDxLon], {
      icon: L.divIcon({ html, iconSize: null, iconAnchor: [0, 0], className: '' }),
      interactive: false, zIndexOffset: 900
    }).addTo(map);
  };

  WORLD_COPIES.forEach(offset => {
    const shiftedArc = baseArc.map(([la, lo]) => [la, lo + offset]);
    const line = L.polyline(shiftedArc, { color, weight: 1.4, opacity: .55, smoothFactor: 1 });
    const deM  = L.marker([deLat, deLon + offset], { icon: dxTriIcon(color, true),  zIndexOffset: 100 });
    const dxM  = L.marker([dxLat, dxLon + offset], { icon: dxTriIcon(color, false), zIndexOffset: 200 });
    const onClick = (e) => { L.DomEvent.stopPropagation(e); showPopup(dxLon + offset); };
    line.on('click', onClick);
    deM.on('click', onClick);
    dxM.on('click', onClick);
    group.addLayer(line);
    group.addLayer(deM);
    group.addLayer(dxM);
  });

  const entry = { spot, group, band, addedAt: now, key: dxSpotKey(spot), fading: false };
  setTimeout(() => dxFadeEntry(entry), DX_LIFETIME_MS);
  return entry;
}

// ── Merge new spots from server into the live canvas ──
function dxMergeSpots(newSpots) {
  if (!window._map) return;
  const now = Date.now();

  // Keys already on canvas (including fading ones — no re-add)
  const seen = new Set(_dxCanvas.map(e => e.key));
  const added = [];
  for (const spot of newSpots) {
    const key = dxSpotKey(spot);
    if (seen.has(key)) continue;
    seen.add(key);
    const entry = dxAddSpot(spot, now);
    if (entry) added.push(entry);
  }

  // Newest first: the server sends each batch in that order
  _dxCanvas = [...added, ..._dxCanvas];
  _dxCanvas.splice(DX_MAX_STORED).forEach(e => window._map.removeLayer(e.group));
  dxUpdateVisible();
}

// ── Show the newest DX_MAX_SPOTS spots that match the band and mode filters ──
function dxUpdateVisible() {
  const map = window._map; if (!map) return;
  let shown = 0;
  _dxCanvas.filter(e => !e.fading).forEach(entry => {
    const visible = shown < DX_MAX_SPOTS && _dxBandsOn.has(entry.band) && dxModeMatch(entry.spot);
    if (visible) shown++;
    if (visible && !map.hasLayer(entry.group)) entry.group.addTo(map);
    if (!visible && map.hasLayer(entry.group)) map.removeLayer(entry.group);
  });
}

// ── Wire DX toggle button (called after initMap) ──
function dxWireControls() {
  document.getElementById('dx-live-btn').addEventListener('click', dxToggle);

  document.getElementById('dx-mode-filter').addEventListener('change', (e) => {
    _dxModeFilter = e.target.value;
    dxUpdateVisible();
  });
}

// ══════════════════════════════════════════
// LOG LAYER  (ADIF import → map dots + arcs)
// ══════════════════════════════════════════

let _logActive    = false;
let _logContacts  = [];        // parsed QSOs
let _logLayers    = { dots: null, lines: null };
let _logOpenPopup = null;
let _logLinesOn   = true;

// ── ADIF parser ──────────────────────────────────────────────────────────────
function parseAdif(text) {
  const contacts = [];
  // Split on <EOR> (case-insensitive)
  const records = text.split(/<eor>/i);
  for (const rec of records) {
    if (!rec.trim()) continue;
    const fields = {};
    // Match <FIELD:length>value
    const re = /<([A-Z_0-9]+):(\d+)(?::[^>]*)?>([^<]*)/gi;
    let m;
    while ((m = re.exec(rec)) !== null) {
      const key = m[1].toUpperCase();
      const len = parseInt(m[2]);
      fields[key] = m[3].substring(0, len).trim();
    }
    if (!fields.CALL) continue;
    contacts.push(fields);
  }
  return contacts;
}

// ── Resolve lat/lon from a QSO record ───────────────────────────────────────
function logQsoLatLon(qso) {
  // 1. Grid square in the ADIF record
  const grid = normGrid(qso.GRIDSQUARE);
  if (grid) return gridToLatLng(grid);
  // 2. Prefix table lookup
  return dxCallToLatLon(qso.CALL);
}

// ── Band color — reuse DX band colors, fall back to blue ────────────────────
function logBandColor(band) {
  if (!band) return '#44aaff';
  const b = band.toLowerCase().replace('m','').trim();
  const entry = DX_BANDS[b];
  return entry ? entry.color : '#44aaff';
}

// ── Clear all log layers from map ───────────────────────────────────────────
function logClearLayers() {
  const map = window._map; if (!map) return;
  Object.values(_logLayers).forEach(lg => { if (lg) map.removeLayer(lg); });
  _logLayers = { dots: null, lines: null };
  if (_logOpenPopup) { map.removeLayer(_logOpenPopup); _logOpenPopup = null; }
}


function logRender() {
  const map = window._map; if (!map) return;
  logClearLayers();
  if (!_logActive || !_logContacts.length) return;

  const filterDays = parseInt(document.getElementById('s-log-filter').value) || 0;
  const cutoff = filterDays ? Date.now() - filterDays * 86400000 : 0;

  const myLoc = S.grid ? gridToLatLng(S.grid) : null;
  // Fallback: derive home location from MY_GRIDSQUARE field in the ADIF records
  let homeLoc = myLoc;
  if (!homeLoc && _logContacts.length) {
    for (const qso of _logContacts) {
      const g = normGrid(qso.MY_GRIDSQUARE || qso.MY_GRID);
      if (g) { homeLoc = gridToLatLng(g); break; }
    }
  }
  if (!homeLoc) {
    document.getElementById('log-count').textContent = 'Set home grid in settings';
    return;
  }

  const dotGroup  = L.layerGroup();
  const lineGroup = L.layerGroup();
  let rendered = 0, skippedDate = 0, skippedCoord = 0;

  for (const qso of _logContacts) {
    if (cutoff && qso.QSO_DATE) {
      const d = qso.QSO_DATE;
      const ts = new Date(`${d.slice(0,4)}-${d.slice(4,6)}-${d.slice(6,8)}`).getTime();
      if (ts < cutoff) { skippedDate++; continue; }
    }

    const loc = logQsoLatLon(qso);
    if (!loc) { skippedCoord++; continue; }

    const [lat, lon] = loc;
    const color = logBandColor(qso.BAND);
    const freqDisplay = qso.FREQ ? `${parseFloat(qso.FREQ).toFixed(3)} MHz` : (qso.BAND || '');
    const dateStr = qso.QSO_DATE
      ? `${qso.QSO_DATE.slice(0,4)}-${qso.QSO_DATE.slice(4,6)}-${qso.QSO_DATE.slice(6,8)}`
      : '';
    const timeStr = qso.TIME_ON ? `${qso.TIME_ON.slice(0,2)}:${qso.TIME_ON.slice(2,4)}z` : '';
    const rst = (qso.RST_SENT && qso.RST_RCVD) ? `${qso.RST_SENT}/${qso.RST_RCVD}` : '';

    const showPopup = (popLon) => {
      if (_logOpenPopup) { map.removeLayer(_logOpenPopup); _logOpenPopup = null; }
      const html = `
        <div class="log-spot-label" style="color:${color};border-color:${color};transform:translate(-50%,-115%)">
          <div class="log-label-call" style="color:${color};margin-top:2px;">${esc(dateStr)}  ${esc(timeStr)}</div>
        </div>`;
      _logOpenPopup = L.marker([lat, popLon], {
        icon: L.divIcon({ html, iconSize: null, iconAnchor: [0,0], className: '' }),
        interactive: false, zIndexOffset: 900
      }).addTo(map);
    };

    WORLD_COPIES.forEach(offset => {
      // Lines drawn first so dots render on top
      if (_logLinesOn && homeLoc) {
        const arcPts = gcPoints(homeLoc[0], homeLoc[1], lat, lon + offset);
        const line = L.polyline(arcPts, { color, weight: 1.2, opacity: .4, smoothFactor: 1 });
        line.on('click', (e) => { L.DomEvent.stopPropagation(e); showPopup(lon + offset); });
        lineGroup.addLayer(line);
      }

      // circleMarker renders as a pure SVG circle exactly at [lat,lon] — no icon offset
      const dot = L.circleMarker([lat, lon + offset], {
        radius: 5, color: 'rgba(0,0,0,0.5)', weight: 1.5,
        fillColor: color, fillOpacity: 0.9
      });
      dot.on('click', (e) => { L.DomEvent.stopPropagation(e); showPopup(lon + offset); });
      dotGroup.addLayer(dot);
    });

    rendered++;
  }


  _logLayers.lines = lineGroup.addTo(map);
  _logLayers.dots  = dotGroup.addTo(map);

  document.getElementById('log-count').textContent = `${rendered} contacts`;
  document.getElementById('sp-log-count').textContent = `${rendered} contacts loaded`;

  // Map click-to-dismiss popup — registered once, not on every render
  if (!window._logMapClickHandler) {
    window._logMapClickHandler = () => {
      if (_logOpenPopup) { map.removeLayer(_logOpenPopup); _logOpenPopup = null; }
    };
    map.on('click', window._logMapClickHandler);
  }
}

// ── Load contacts from localStorage on startup ───────────────────────────────
function logLoadStored() {
  try {
    const raw = localStorage.getItem('hfw_log');
    if (raw) { _logContacts = JSON.parse(raw); updateLogUI(); }
  } catch(e) { _logContacts = []; }
}

function updateLogUI() {
  const hasLog = _logContacts.length > 0;
  document.getElementById('log-clear-btn').style.display    = hasLog ? '' : 'none';
  document.getElementById('sp-log-clear-row').style.display = hasLog ? '' : 'none';
  document.getElementById('sp-log-count').textContent       = hasLog ? `${_logContacts.length} contacts loaded` : '';
  document.getElementById('log-count').textContent          = hasLog && _logActive ? `${_logContacts.length} contacts` : '';
}

// ── Toggle LOG layer on/off ──────────────────────────────────────────────────
function logToggle() {
  // If trying to activate with no contacts, show friendly prompt
  if (!_logActive && !_logContacts.length) {
    showToast('No log loaded — import your ADIF file or sync from QRZ in ⚙ Settings → Contact Log', 4000);
    return;
  }
  _logActive = !_logActive;
  const btn      = document.getElementById('log-live-btn');
  const controls = document.getElementById('log-controls');
  btn.classList.toggle('active', _logActive);
  controls.style.display = _logActive ? 'flex' : 'none';
  if (_logActive) { logRender(); }
  else { logClearLayers(); }
}

// ── File import handler ──────────────────────────────────────────────────────
function logHandleFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    const text = e.target.result;

    const contacts = parseAdif(text);

    if (!contacts.length) {
      alert('No contacts found in that file. Make sure it is a valid ADIF (.adi or .adif) file.');
      return;
    }
    _logContacts = contacts;
    try { localStorage.setItem('hfw_log', JSON.stringify(_logContacts)); } catch(e) {}
    updateLogUI();
    if (_logActive) logRender();
    if (!_logActive) logToggle();
  };
  reader.readAsText(file);
}

// ══════════════════════════════════════════
// QRZ LOGBOOK API FETCH
// ══════════════════════════════════════════
// Spec: https://www.qrz.com/docs/logbook/QRZLogbookAPI.html
// Proxied through start.py /qrz-log (POST) to avoid CORS
// Requires QRZ XML subscription + logbook API key

async function qrzFetchLog() {
  // Read the field itself: S.qrzKey is only updated when Settings closes
  const key = document.getElementById('s-qrzkey').value.trim();
  S.qrzKey = key;
  saveState();
  if (!key) {
    qrzSetStatus('error', 'Enter your QRZ API key above first.');
    return;
  }

  const statusRow = document.getElementById('sp-qrz-status-row');
  statusRow.style.display = '';
  qrzSetStatus('loading', 'Connecting to QRZ…');

  let allAdif    = '';
  let afterLogId = 0;
  let page       = 0;
  let totalFetched = 0;

  try {
    // Paginate: fetch pages of 250 until we get fewer than 250 back
    while (true) {
      page++;
      qrzSetStatus('loading', `Fetching page ${page}… (${totalFetched} QSOs so far)`);

      const resp = await fetch('/qrz-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key,
          options: `MAX:250,AFTERLOGID:${afterLogId}`,
        }),
      });

      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      if (data.error) {
        qrzSetStatus('error', data.error);
        return;
      }

      const adif  = data.adif  || '';
      const count = parseInt(data.count || '0');

      allAdif += adif;
      totalFetched += count;

      // Find highest app_qrzlog_logid in this page for pagination
      const logids = (data.logids || '').split(',').map(Number).filter(Boolean);
      const maxId  = logids.length ? Math.max(...logids) : 0;

      if (count < 250 || maxId === 0) break;   // last page
      afterLogId = maxId;

      // Safety cap — prevent runaway loops on very large logs
      if (page >= 40) {
        qrzSetStatus('warn', `Stopped at ${totalFetched} QSOs (40-page limit). Use date filter to narrow.`);
        break;
      }
    }

    if (!allAdif.trim()) {
      qrzSetStatus('warn', 'No QSOs found in this logbook.');
      return;
    }

    // Parse combined ADIF and load into the log layer
    const contacts = parseAdif(allAdif);
    if (!contacts.length) {
      qrzSetStatus('error', 'Could not parse QSO records from response.');
      return;
    }

    _logContacts = contacts;
    try { localStorage.setItem('hfw_log', JSON.stringify(_logContacts)); } catch(e) {}
    updateLogUI();
    qrzSetStatus('ok', `✓ ${contacts.length} QSOs loaded from QRZ`);

    if (!_logActive) logToggle();
    else logRender();

  } catch(e) {
    qrzSetStatus('error', `${e.message} — is start.py running?`);
  }
}

function qrzSetStatus(type, msg) {
  const el = document.getElementById('sp-qrz-status');
  if (!el) return;
  el.textContent = msg;
  el.style.color = type === 'ok'      ? 'var(--green)'
                 : type === 'error'   ? 'var(--red)'
                 : type === 'warn'    ? 'var(--yellow)'
                 : 'var(--text-dim)';
}
// ── Wire all log controls ────────────────────────────────────────────────────
function logWireControls() {
  // Toggle button — with friendly prompt if no log loaded
  document.getElementById('log-live-btn').addEventListener('click', logToggle);

  // File input (hidden) — triggered from settings only
  const fileInput = document.getElementById('log-file-input');
  fileInput.addEventListener('change', (e) => { logHandleFile(e.target.files[0]); e.target.value=''; });

  // Import button in settings panel only
  document.getElementById('sp-log-import-btn').addEventListener('click', () => fileInput.click());
  document.getElementById('sp-qrz-sync-btn').addEventListener('click', qrzFetchLog);

  // Clear buttons
  const clearLog = () => {
    _logContacts = [];
    localStorage.removeItem('hfw_log');
    logClearLayers();
    updateLogUI();
  };
  document.getElementById('log-clear-btn').addEventListener('click', clearLog);
  document.getElementById('sp-log-clear-btn').addEventListener('click', clearLog);

  // Date filter change
  document.getElementById('s-log-filter').addEventListener('change', () => {
    if (_logActive) logRender();
  });
}

// ══════════════════════════════════════════
// MOBILE SIDEBAR TOGGLE
// ══════════════════════════════════════════
(function() {
  const sidebar  = document.querySelector('.solar-sidebar');
  const fab      = document.getElementById('sidebar-fab');
  const backdrop = document.getElementById('sidebar-backdrop');

  function openSidebar() {
    sidebar.classList.add('open');
    backdrop.classList.add('open');
    fab.classList.add('open');
    fab.textContent = '✕ DATA';
    // Hide zoom control when sidebar covers the map (mobile only)
    if (window.innerWidth <= 960) document.body.classList.add('panel-open');
  }
  function closeSidebar() {
    sidebar.classList.remove('open');
    backdrop.classList.remove('open');
    fab.classList.remove('open');
    fab.textContent = '☀ DATA';
    document.body.classList.remove('panel-open');
  }

  fab.addEventListener('click', () =>
    sidebar.classList.contains('open') ? closeSidebar() : openSidebar()
  );
  backdrop.addEventListener('click', closeSidebar);

  // Wire sidebar-close button (in-panel)
  const closeBtn = document.getElementById('sidebar-close');
  if (closeBtn) closeBtn.addEventListener('click', closeSidebar);

  // Orientation: close and invalidate
  window.addEventListener('orientationchange', () => {
    closeSidebar();
    setTimeout(() => { window._map?.invalidateSize(); _wxMap?.invalidateSize(); }, 350);
  });

  // Resize: close on desktop restore, always invalidate
  window.addEventListener('resize', () => {
    if (window.innerWidth > 960) closeSidebar();
    clearTimeout(window._resizeTimer);
    window._resizeTimer = setTimeout(() => {
      window._map?.invalidateSize();
      _wxMap?.invalidateSize();
    }, 200);
  });
})();
initMap();
dxWireControls();
logWireControls();
logLoadStored();
dxToggle();
fetchAll();

// Draw QTH home grid highlight at boot without moving the map
if (S.grid && window._map) goToGrid(S.grid, false, false);

// Solar position updates every 60s regardless of active view
// This keeps the greyline current for 24/7 unattended display
updateGreyline();
setInterval(updateGreyline, 60000);
setInterval(() => {
  _greyTick = (_greyTick + 1) % 60;
  const el = document.getElementById('grey-next');
  if (el) el.textContent = `Refreshes in: ${60 - _greyTick}s`;
}, 1000);

// ══════════════════════════════════════════
// RELOAD AFTER AN UPDATE
// ══════════════════════════════════════════
// /stats carries a fingerprint of the page's files. When it changes, a new
// version is live: reload once nobody is using the page, and come back with the
// same view and layers. (The map position and settings are always saved.)
const RELOAD_IDLE_MS = 60 * 1000;
let _siteVersion = null, _newVersion = null, _lastInput = 0;

['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(type =>
  window.addEventListener(type, () => { _lastInput = Date.now(); }, { passive: true, capture: true }));

function noteSiteVersion(version) {
  if (!version) return;
  if (!_siteVersion) _siteVersion = version;
  _newVersion = version === _siteVersion ? null : version;
}

function reloadIfUpdated() {
  if (!_newVersion || Date.now() - _lastInput < RELOAD_IDLE_MS) return;
  if (document.getElementById('settings-overlay').classList.contains('open')) return;
  try {
    // Never reload twice for one version, so a half-finished deploy can't cause a loop
    if (sessionStorage.getItem('hfw_reloaded_for') === _newVersion) return;
    sessionStorage.setItem('hfw_reloaded_for', _newVersion);
    sessionStorage.setItem('hfw_restore', JSON.stringify({
      view:     _activeMap,
      wxMode:   _wxMode,
      grid:     document.getElementById('chk-fields').checked,
      greyline: _gridGreyOn,
      dx:       _dxActive,
      dxMode:   _dxModeFilter,
      log:      _logActive,
    }));
  } catch(e) { return; }
  location.reload();
}
setInterval(reloadIfUpdated, 15 * 1000);

(function restoreAfterReload() {
  let was = null;
  try {
    was = JSON.parse(sessionStorage.getItem('hfw_restore'));
    sessionStorage.removeItem('hfw_restore');
  } catch(e) {}
  if (!was) return;
  for (const [id, on] of [['chk-fields', was.grid], ['chk-greyline', was.greyline]]) {
    const box = document.getElementById(id);
    if (box.checked !== on) box.click();
  }
  if (was.dx !== _dxActive) dxToggle();
  if (_dxActive) document.getElementById('dx-mode-filter').value = _dxModeFilter = was.dxMode;
  if (was.log && !_logActive && _logContacts.length) logToggle();
  _wxMode = was.wxMode;
  if (was.view !== _activeMap) switchMap(was.view, true);
})();

// ══════════════════════════════════════════
// VISITOR STATS  (polls /stats every 5 min)
// ══════════════════════════════════════════
(function() {
  const el = document.getElementById('visitor-stats');
  if (!el) return;

  function fmt(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000)    return (n / 1000).toFixed(1) + 'K';
    return String(n);
  }

  async function fetchStats() {
    try {
      const r = await fetch('/stats', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      noteSiteVersion(d.version);
      if (d.error) return;
      el.textContent = `Active: ${fmt(d.active)}  |  Visits: ${fmt(d.total)}`;
      el.style.display = 'inline';
    } catch(e) {
      // Silently ignore — stats are non-critical
    }
  }

  fetchStats();
  setInterval(fetchStats, 5 * 60 * 1000); // refresh every 5 minutes
})();

// ══════════════════════════════════════════
// FEATURE TRACKING  (fire-and-forget → POST /track)
// ══════════════════════════════════════════
function track(event, detail) {
  try {
    fetch('/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, detail: detail || '' }),
      keepalive: true,
    }).catch(() => {});
  } catch (e) {}
}

// ══════════════════════════════════════════
// ANALYTICS PANEL  (Settings → Analytics, loaded on open)
// ══════════════════════════════════════════
function flagEmoji(cc) {
  if (!cc || cc.length !== 2) return '';
  return String.fromCodePoint(...[...cc.toUpperCase()].map(c => 127397 + c.charCodeAt(0)));
}

const PROXY_LABELS = { dx: 'DX Cluster', hamqsl: 'HamQSL Solar', owm: 'OWM Weather', qrz: 'QRZ Logbook' };

// Only the site owner can read these: the key must match HFW_ADMIN_KEY on the server
async function loadAnalytics() {
  const statusEl = document.getElementById('an-status');
  const bodyEl   = document.getElementById('an-body');
  const key      = document.getElementById('s-adminkey').value.trim();
  bodyEl.style.display = 'none';
  statusEl.textContent = '';
  if (!key) return;

  let data = null;
  try {
    const r = await fetch('/analytics', { cache: 'no-store', headers: { 'X-Admin-Key': encodeURIComponent(key) } });
    data = await r.json();
  } catch(e) {}
  if (!data || data.error) {
    statusEl.textContent = data?.error || 'Unavailable';
    return;
  }
  S.adminKey = key;
  saveState();
  bodyEl.style.display = '';

  const dailyEl     = document.getElementById('an-daily');
  const hourlyEl    = document.getElementById('an-hourly');
  const proxiesEl   = document.getElementById('an-proxies');
  const countriesEl = document.getElementById('an-countries');
  const featuresEl  = document.getElementById('an-features');

  // Traffic trend — one bar per day, last 30 days
  const maxDaily = Math.max(1, ...data.daily.map(d => d.count));
  dailyEl.innerHTML = data.daily.length
    ? data.daily.map(d => `<div class="an-bar" style="height:${Math.max(6, d.count / maxDaily * 100)}%" title="${d.date}: ${d.count} visit${d.count===1?'':'s'}"></div>`).join('')
    : '<span class="an-empty">No visits yet</span>';

  // Peak hours — 24 bars, UTC hour-of-day, all-time
  const maxHourly = Math.max(1, ...data.hourly);
  hourlyEl.innerHTML = data.hourly.map((c, h) =>
    `<div class="an-bar" style="height:${Math.max(6, c / maxHourly * 100)}%" title="${String(h).padStart(2,'0')}:00 UTC — ${c} visit${c===1?'':'s'}"></div>`
  ).join('');

  // Upstream proxy health
  const proxRows = Object.entries(PROXY_LABELS).map(([key, label]) => {
    const p = data.proxies[key];
    if (!p) return `<div class="an-line"><span class="dot err" style="animation:none;background:var(--border);box-shadow:none;"></span>${label}<span class="an-val">no data</span></div>`;
    const total = p.ok + p.fail;
    const pct = total ? Math.round(p.ok / total * 100) : 0;
    const cls = pct >= 95 ? '' : pct >= 80 ? 'stale' : 'err';
    return `<div class="an-line"><span class="dot ${cls}" style="animation:none;"></span>${label}<span class="an-val">${pct}% (${p.ok}/${total})</span></div>`;
  });
  proxiesEl.innerHTML = proxRows.join('');

  // Top countries
  countriesEl.innerHTML = data.countries.length
    ? data.countries.map(c => `<div class="an-line">${flagEmoji(c.country)} ${esc(c.country)}<span class="an-val">${c.count}</span></div>`).join('')
    : '<span class="an-empty">No data yet</span>';

  // Feature usage
  featuresEl.innerHTML = data.features.length
    ? data.features.map(f => `<div class="an-line">${esc(f.event)}${f.detail ? ': ' + esc(f.detail) : ''}<span class="an-val">${f.count}</span></div>`).join('')
    : '<span class="an-empty">No data yet</span>';
}
