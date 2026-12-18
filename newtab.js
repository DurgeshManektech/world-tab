// World Tab: clocks + grouped bookmarks. Data lives in chrome.storage.local
// (falls back to localStorage when opened as a plain page for previewing).

const COLORS = ['#5b6cff', '#22c1a1', '#f5a524', '#ef5da8', '#38bdf8', '#a78bfa', '#f97316', '#84cc16'];
// Wallpapers: [name, light version, dark version]. Each one is a clearly different color scheme.
const mesh = (a, b, c, base) =>
  `radial-gradient(at 12% 12%,${a} 0,transparent 48%),radial-gradient(at 88% 18%,${b} 0,transparent 48%),radial-gradient(at 50% 100%,${c} 0,transparent 55%),linear-gradient(${base},${base})`;   // last layer must be an image, not a bare color
const WALLS = [
  ['Pastel dream',  'linear-gradient(135deg,#e0e7ff,#fce7f3 55%,#dbeafe)', 'linear-gradient(135deg,#0f1226,#1b1440 55%,#0c1a3a)'],
  ['Sunset',        'linear-gradient(135deg,#ffd6a5,#ff9a9e 50%,#c9a0ff)', 'linear-gradient(135deg,#3a1420,#4a1f3d 50%,#1f1450)'],
  ['Ocean',         'linear-gradient(135deg,#a1e3ff,#6cb4f5 50%,#8f9bff)', 'linear-gradient(135deg,#04202e,#0a3556 50%,#13235f)'],
  ['Forest',        'linear-gradient(135deg,#c7f0c2,#8fd9a8 50%,#7cc4c4)', 'linear-gradient(135deg,#06200f,#0b3a2a 50%,#0b2f3a)'],
  ['Lavender',      'linear-gradient(135deg,#e9d5ff,#c4b5fd 50%,#a5b4fc)', 'linear-gradient(135deg,#1a1033,#2a1a5e 50%,#161a4f)'],
  ['Candy',         'linear-gradient(135deg,#ffc2e2,#ffb3c7 45%,#ffd6a8)', 'linear-gradient(135deg,#3a0f2a,#4a1530 50%,#3d1f14)'],
  ['Lime',          'linear-gradient(135deg,#fff7ae,#d4f78a 50%,#86e3b4)', 'linear-gradient(135deg,#2a2a06,#1f3a0b 50%,#0b3a2a)'],
  ['Coral reef',    'linear-gradient(135deg,#ffb199,#ff8fb3 50%,#b4a0ff)', 'linear-gradient(135deg,#3b1209,#4d0f2e 50%,#201354)'],
  ['Sky',           'linear-gradient(180deg,#bfe6ff,#e6dcff)',             'linear-gradient(180deg,#07142b,#1a1c52)'],
  ['Rose gold',     'linear-gradient(135deg,#ffe3e3,#f4bcc4 50%,#e0b7d6)', 'linear-gradient(135deg,#2b1417,#3a1a22 50%,#2a1730)'],
  ['Sand dune',     'linear-gradient(135deg,#f6e7c8,#e9c99b 50%,#d9a98b)', 'linear-gradient(135deg,#2b2113,#3a2a16 50%,#2f1d14)'],
  ['Northern lights', mesh('#7de8c5', '#8fb4ff', '#d9a6ff', '#eef6ff'),    mesh('#0f6b57', '#24409b', '#6a2c9c', '#080c1a')],
  ['Sunrise',       mesh('#ffd194', '#ff9aa2', '#ffc3f0', '#fff4ec'),      mesh('#7a3b0e', '#8a1f3b', '#52206b', '#140a10')],
  ['Peacock',       mesh('#6fe0e8', '#7aa7ff', '#9ef0c4', '#effcff'),      mesh('#0c6672', '#1d3f9a', '#0d6a4a', '#06141a')],
  ['Blush',         mesh('#ffc9d9', '#ffe0b8', '#d8c8ff', '#fff6fa'),      mesh('#6b1f3a', '#6b4a1a', '#3d2a7a', '#12080d')],
  ['Citrus',        mesh('#ffe27a', '#ffb36b', '#ff8e8e', '#fffaf0'),      mesh('#6b5a0a', '#7a3d0c', '#7a1f1f', '#140f06')],
  ['Moonlight',     'linear-gradient(135deg,#e6e9f5,#cfd6f0 50%,#e4dcf5)', 'linear-gradient(135deg,#000000,#0d1b3a 55%,#1b0f3a)'],
  ['Slate',         'linear-gradient(135deg,#f1f5f9,#d5dde8)',             'linear-gradient(135deg,#0b0e14,#171c27)'],
  ['Graphite',      'linear-gradient(135deg,#f4f4f5,#e4e4e7)',             'linear-gradient(135deg,#0e0e10,#1f1f24)'],
  ['Emerald night', 'linear-gradient(135deg,#d3f5e6,#a7e3c9)',             'linear-gradient(135deg,#03150f,#0a3324)']
];

// ---------- data model ----------
// root = { v: 2, hour12, theme, active: <space id>, spaces: [space, ...] }
// A space has its own clocks, groups and wallpaper. hour12 and theme are shared by every space.
const SPACE_KEYS = ['clocks', 'groups', 'notes', 'bg', 'wallKind', 'wallColor', 'wallImage', 'wallVeil', 'wallLum'];
const defaultClocks = () => [
  { tz: Intl.DateTimeFormat().resolvedOptions().timeZone, label: 'Local' },
  { tz: 'UTC', label: 'UTC' },
  { tz: 'America/New_York', label: 'New York' },
  { tz: 'Europe/London', label: 'London' },
  { tz: 'Asia/Kolkata', label: 'India' },
  { tz: 'Asia/Tokyo', label: 'Tokyo' }
];
const newSpace = (name, over = {}) => ({
  id: uid(), name, icon: '',
  clocks: defaultClocks(),
  groups: [{ id: uid(), name: 'Favorites', color: COLORS[0], items: [] }],
  notes: [],             // floating sticky notes, see notes.js
  bg: 0,                // index into WALLS
  wallKind: 'preset',    // 'preset' | 'color' | 'image'
  wallColor: '#5b6cff',
  wallImage: '',         // downscaled JPEG data URL, kept only on this device
  wallVeil: 12,          // % of light/dark laid over a picture or custom color (0 = untouched)
  ...over
});

// Accepts anything we have ever saved: the old single-page format (becomes the space "Main"),
// the spaces format, or nothing at all (first run).
function normalize(saved) {
  const r = { v: 2, hour12: false, theme: 'auto', showNotes: true, ...saved };
  if (!Array.isArray(r.spaces) || !r.spaces.length) {
    const sp = newSpace('Main');
    for (const k of SPACE_KEYS) if (saved && saved[k] !== undefined) sp[k] = saved[k];
    r.spaces = [sp];
  } else {
    r.spaces = r.spaces.map((s) => ({ ...newSpace(s.name || 'Space'), ...s }));
  }
  r.spaces.forEach((s) => { s.notes = fixNotes(s.notes); });
  r.showNotes = r.showNotes !== false;
  SPACE_KEYS.forEach((k) => delete r[k]);                    // no per-space fields at the top level any more
  r.spaces.forEach((s) => { if (s.wallKind === 'image' && !s.wallImage) s.wallKind = 'preset'; });   // backups leave photos out
  if (!r.spaces.some((s) => s.id === r.active)) r.active = r.spaces[0].id;
  return r;
}

let root = normalize(null);
const space = () => root.spaces.find((s) => s.id === root.active) || root.spaces[0];
// `state` reads and writes the active space's fields, and the shared ones on root,
// so the rest of the code does not need to know that spaces exist.
const state = new Proxy({}, {
  get: (_, k) => (SPACE_KEYS.includes(k) ? space()[k] : root[k]),
  set: (_, k, v) => { (SPACE_KEYS.includes(k) ? space() : root)[k] = v; return true; }
});
let filter = '';
let drag = null; // { gid, bid } | { tab } | { space }

const $ = (id) => document.getElementById(id);
function uid() { return Math.random().toString(36).slice(2, 10); }
const colorOf = (g, i) => g.color || COLORS[i % COLORS.length];

// ---------- storage ----------
const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;

async function load() {
  let saved;
  if (hasChrome) saved = (await chrome.storage.local.get('worldTab')).worldTab;
  else { try { saved = JSON.parse(localStorage.getItem('worldTab')); } catch {} }
  root = normalize(saved);
}
function save() {
  if (hasChrome) chrome.storage.local.set({ worldTab: root });
  else localStorage.setItem('worldTab', JSON.stringify(root));
}

// ---------- dialogs (replace prompt/confirm/alert) ----------
let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}

// ---------- automatic backups (the work is done by background.js) ----------
const SETTINGS_KEY = 'wtBackup';
const hasBackup = hasChrome && chrome.runtime?.id && chrome.downloads;
async function backupSettings() {
  if (!hasChrome) return { freq: 'off', last: 0 };
  return { freq: 'daily', last: 0, ...((await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY] || {}) };
}
function ago(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 2) return 'just now';
  if (m < 90) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hours ago`;
  return `${Math.round(h / 24)} days ago`;
}
async function refreshBackupUI() {
  const s = await backupSettings();
  $('backupFreq').textContent = 'Auto-backup: ' + { daily: 'Daily', weekly: 'Weekly', off: 'Off' }[s.freq];
  const info = $('backupInfo');
  info.classList.toggle('warn', !!s.lastError || (s.freq !== 'off' && !s.last));
  if (!hasBackup) info.textContent = 'Backups work when installed as an extension.';
  else if (s.lastError) info.textContent = 'Last backup failed: ' + s.lastError;
  else if (s.last) info.textContent = `Last backup ${ago(s.last)} (${s.lastCount} bookmarks). Saved in Downloads/WorldTab-Backups.`;
  else info.textContent = 'No backup yet. Files go to Downloads/WorldTab-Backups.';
}
function setupBackup() {
  $('backupNow').onclick = async () => {
    if (!hasBackup) return toast('Backups work when installed as an extension.');
    const r = await chrome.runtime.sendMessage({ type: 'backupNow' });
    toast(r?.ok ? `Backed up ${r.count} bookmarks to Downloads/${r.filename}` : r?.skipped === 'empty' ? 'Nothing to back up yet.' : 'Backup failed: ' + (r?.error || 'unknown error'), 4500);
    refreshBackupUI();
  };
  $('backupFreq').onclick = async () => {
    if (!hasBackup) return toast('Backups work when installed as an extension.');
    const s = await backupSettings();
    const freq = { daily: 'weekly', weekly: 'off', off: 'daily' }[s.freq];
    await chrome.storage.local.set({ [SETTINGS_KEY]: { ...s, freq } });
    toast('Auto-backup: ' + { daily: 'daily', weekly: 'weekly', off: 'off' }[freq]);
    refreshBackupUI();
  };
  document.querySelector('#moreBtn').addEventListener('click', refreshBackupUI);
  if (hasBackup) chrome.runtime.sendMessage({ type: 'backupCheck' }).catch(() => {});   // run a due backup now
}

// If the data is gone but we know a backup was made, say so instead of showing a silent empty page.
async function warnIfEmpty() {
  if (!hasBackup) return;
  const s = await backupSettings();
  const total = root.spaces.flatMap((sp) => sp.groups).reduce((n, g) => n + g.items.length, 0);
  if (!total && s.last) toast('Your bookmarks look empty. Restore: ⋯ menu → Import backup, using a file from Downloads/WorldTab-Backups.', 9000);
}

// fields: [{ name, label, value, placeholder, list, required, colors }] -> object | null
function ask(title, fields, { ok = 'Save', message = '' } = {}) {
  return new Promise((resolve) => {
    const dlg = $('dlg'), box = $('dlgFields');
    $('dlgTitle').textContent = title;
    $('dlgMsg').textContent = message; $('dlgMsg').hidden = !message;
    $('dlgOk').textContent = ok;
    box.innerHTML = '';
    fields.forEach((f) => {
      if (f.colors) {
        const sw = document.createElement('div'); sw.className = 'swatches';
        COLORS.forEach((c) => {
          const l = document.createElement('label');
          l.innerHTML = `<input type="radio" name="${f.name}" value="${c}" ${c === f.value ? 'checked' : ''}><i style="background:${c}"></i>`;
          sw.appendChild(l);
        });
        box.appendChild(sw); return;
      }
      if (f.tz) { box.appendChild(tzPicker(f)); return; }
      const l = document.createElement('label'); l.className = 'field';
      const s = document.createElement('span'); s.textContent = f.label;
      const i = document.createElement('input');
      if (f.type) i.type = f.type;
      i.name = f.name; i.value = f.value || ''; i.placeholder = f.placeholder || '';
      i.required = !!f.required; i.autocomplete = 'off';
      if (f.list) i.setAttribute('list', f.list);
      l.append(s, i); box.appendChild(l);
    });
    let done = false;
    const finish = (val) => { if (done) return; done = true; if (dlg.open) dlg.close(); resolve(val); };
    const form = $('dlgForm');
    form.onsubmit = (e) => {
      e.preventDefault();
      if (e.submitter?.value !== 'ok') return finish(null);
      const data = {};
      new FormData(form).forEach((v, k) => (data[k] = String(v).trim()));
      finish(data);
    };
    dlg.oncancel = () => finish(null);   // Esc
    dlg.onclose = () => finish(null);    // any other way of closing
    dlg.showModal();
    box.querySelector('input:not([type=radio])')?.focus();
  });
}
async function confirmBox(title, message, ok = 'Confirm') {
  return !!(await ask(title, [], { ok, message }));
}

// ---------- header ----------
const THEME_ICONS = {
  auto: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/></svg>',
  dark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>'
};
function applyTheme() {
  const dark = state.theme === 'dark' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.setProperty('--wall', wallValue(dark));
  updateHeaderTone(dark);
  if (!$('wallPop').hidden) renderWallPicker();
  $('themeBtn').innerHTML = THEME_ICONS[state.theme];
  $('themeBtn').title = `Theme: ${state.theme}`;
}
// ---------- wallpaper ----------
// The CSS background for the current wallpaper. A picture or a custom color gets a light/dark veil so text stays readable.
function wallValue(dark) {
  const a = Math.max(0, Math.min(80, Number(state.wallVeil) || 0)) / 100;
  const veil = dark ? `rgba(10,12,24,${a})` : `rgba(255,255,255,${a})`;
  if (state.wallKind === 'image' && state.wallImage) return `linear-gradient(${veil},${veil}),url("${state.wallImage}")`;
  if (state.wallKind === 'color') return `linear-gradient(${veil},${veil}),linear-gradient(${state.wallColor},${state.wallColor})`;
  return WALLS[state.bg % WALLS.length][dark ? 2 : 1];
}

// ---- header text that follows the wallpaper ----
// Brightness 0..1 of the top part of a picture (where the greeting sits).
async function measureTopLum(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = 64, h = 36, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, Math.ceil(h * 0.35)).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return sum / (d.length / 4) / 255;
}
function hexLum(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}
let measuringWall = false;
// Sets html[data-hd] to "light" or "dark" (the text color the header should use), or removes it for gradients.
function updateHeaderTone(dark) {
  const root = document.documentElement;
  let lum = null;
  if (state.wallKind === 'color') lum = hexLum(state.wallColor);
  else if (state.wallKind === 'image' && state.wallImage) {
    if (typeof state.wallLum === 'number') lum = state.wallLum;
    else if (!measuringWall) {            // a picture saved before this feature: measure it once
      measuringWall = true;
      const sp = space();                 // write the result to the space it was measured for, even if the user switches meanwhile
      measureTopLum(sp.wallImage).then((l) => { sp.wallLum = l; save(); }).catch(() => { sp.wallLum = 0.5; })
        .finally(() => { measuringWall = false; updateHeaderTone(isDark()); });
    }
  }
  if (lum === null) { delete root.dataset.hd; return; }
  const a = Math.max(0, Math.min(80, Number(state.wallVeil) || 0)) / 100;
  const veilLum = dark ? 0.05 : 1;
  const eff = lum * (1 - a) + veilLum * a;        // brightness the reader actually sees
  root.dataset.hd = eff < 0.52 ? 'light' : 'dark'; // dark background -> light text, and the other way round
}

function isDark() {
  return state.theme === 'dark' || (state.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
}

function renderWallPicker() {
  const dark = isDark();
  const pop = $('wallPop');
  pop.innerHTML = '<div class="wall-title">Wallpaper</div><div class="wall-grid"></div><div class="wall-tools"></div>';
  const grid = pop.querySelector('.wall-grid');
  WALLS.forEach((w, i) => {
    const sw = document.createElement('div');
    sw.className = 'wall-sw' + (state.wallKind === 'preset' && state.bg === i ? ' sel' : '');
    sw.style.background = w[dark ? 2 : 1];
    sw.title = w[0]; sw.setAttribute('role', 'button'); sw.tabIndex = 0;
    sw.onclick = () => { state.wallKind = 'preset'; state.bg = i; save(); applyTheme(); };
    sw.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sw.click(); } };
    grid.appendChild(sw);
  });

  const tools = pop.querySelector('.wall-tools');
  const shuffle = document.createElement('button');
  shuffle.className = 'btn'; shuffle.textContent = 'Shuffle';
  shuffle.onclick = () => {
    let i; do { i = Math.floor(Math.random() * WALLS.length); } while (WALLS.length > 1 && state.wallKind === 'preset' && i === state.bg);
    state.wallKind = 'preset'; state.bg = i; save(); applyTheme();
  };
  const colorLabel = document.createElement('label');
  colorLabel.className = 'btn wall-color' + (state.wallKind === 'color' ? ' sel' : '');
  colorLabel.innerHTML = '<span>Color</span><input type="color">';
  const colorInput = colorLabel.querySelector('input');
  colorInput.value = state.wallColor;
  colorInput.oninput = () => { state.wallKind = 'color'; state.wallColor = colorInput.value; document.documentElement.style.setProperty('--wall', wallValue(isDark())); updateHeaderTone(isDark()); };
  colorInput.onchange = () => { save(); applyTheme(); };
  const upload = document.createElement('button');
  upload.className = 'btn' + (state.wallKind === 'image' ? ' sel' : ''); upload.textContent = 'Image…';
  upload.onclick = () => $('wallFile').click();
  tools.append(shuffle, colorLabel, upload);

  // Overlay slider: only meaningful for a picture or a custom color
  if (state.wallKind === 'image' || state.wallKind === 'color') {
    const row = document.createElement('div');
    row.className = 'wall-veil';
    row.innerHTML = '<label>Overlay <b></b></label><input type="range" min="0" max="80" step="1">';
    const range = row.querySelector('input'), val = row.querySelector('b');
    range.value = state.wallVeil; val.textContent = state.wallVeil + '%';
    range.oninput = () => {
      state.wallVeil = Number(range.value); val.textContent = state.wallVeil + '%';
      document.documentElement.style.setProperty('--wall', wallValue(isDark()));
      updateHeaderTone(isDark());
    };
    range.onchange = () => save();
    pop.appendChild(row);
  }
}

// Shrink the picture so it stays small in storage (max 1920px wide, JPEG).
async function setWallImage(file) {
  if (!file) return;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1920 / bmp.width);
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    state.wallImage = c.toDataURL('image/jpeg', 0.82);
    state.wallLum = await measureTopLum(state.wallImage);
    state.wallKind = 'image';
    save(); applyTheme();
  } catch { toast('Could not read that image.'); }
}

function renderGreeting() {
  const h = new Date().getHours();
  $('greet').textContent = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  $('today').textContent = new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

// ---------- clocks ----------
const TICKS = Array.from({ length: 12 }, (_, i) => {
  const a = i * 30, long = i % 3 === 0;
  return `<line class="tk${long ? ' big' : ''}" x1="50" y1="${long ? 7 : 8}" x2="50" y2="${long ? 15 : 12}" transform="rotate(${a} 50 50)"/>`;
}).join('');
const ANALOG = `<svg class="analog" viewBox="0 0 100 100" aria-hidden="true">
  <circle class="face" cx="50" cy="50" r="47"/>${TICKS}
  <line class="hh" x1="50" y1="52" x2="50" y2="28"/>
  <line class="mh" x1="50" y1="54" x2="50" y2="16"/>
  <line class="sh" x1="50" y1="58" x2="50" y2="12"/>
  <circle class="pin" cx="50" cy="50" r="3.2"/></svg>`;

// small line icons used on buttons
const IC = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  open: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-4-4L4 16v4zM13.5 6.5l4 4"/></svg>',
  del:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5"/></svg>',
  all:  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="14" height="13" rx="2.5"/><path d="M7 7V5.5A1.5 1.5 0 0 1 8.5 4H19a2 2 0 0 1 2 2v9"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  grip: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor" stroke="none"><circle cx="9" cy="5.5" r="1.7"/><circle cx="15" cy="5.5" r="1.7"/><circle cx="9" cy="12" r="1.7"/><circle cx="15" cy="12" r="1.7"/><circle cx="9" cy="18.5" r="1.7"/><circle cx="15" cy="18.5" r="1.7"/></svg>'
};

// ---- drag helpers. `drag` is one of: { gid, bid } bookmark | { tab } open tab | { space } | { group } | { clock } (index)
const clearMarks = () => document.querySelectorAll('.drop-before, .drop-after, .col-over')
  .forEach((el) => el.classList.remove('drop-before', 'drop-after', 'col-over'));
const endDrag = () => {
  clearMarks();
  document.querySelectorAll('.dragging, .over').forEach((el) => el.classList.remove('dragging', 'over'));
};
const pointerAfter = (e, el, axis) => {            // is the pointer past the middle of el?
  const r = el.getBoundingClientRect();
  return axis === 'x' ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
};

function moveClock(from, to) {
  if (from === to || from + 1 === to) return;      // dropped where it already is
  const [c] = state.clocks.splice(from, 1);
  state.clocks.splice(from < to ? to - 1 : to, 0, c);
  save(); renderClocks();
}

function renderClocks() {
  const wrap = $('clocks');
  wrap.innerHTML = '';
  state.clocks.forEach((c, i) => {
    const el = document.createElement('div');
    el.className = 'clock';
    el.dataset.i = i;
    el.innerHTML = `<button class="x" title="Remove">✕</button>${ANALOG}
      <div class="info"><div class="label"></div><div class="time"><span class="hms"></span><span class="ampm"></span></div><div class="date"></div></div>`;
    el.querySelector('.label').textContent = c.label || c.tz;
    el.querySelector('.x').onclick = () => { state.clocks.splice(i, 1); save(); renderClocks(); };

    // drag a clock left or right to reposition it
    el.draggable = true;
    el.ondragstart = (e) => {
      drag = { clock: i };
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.label || c.tz);
      setTimeout(() => el.classList.add('dragging'), 0);
    };
    el.ondragend = () => { drag = null; endDrag(); };
    el.ondragover = (e) => {
      if (!drag || drag.clock === undefined) return;
      e.preventDefault();
      clearMarks();
      if (drag.clock !== i) el.classList.add(pointerAfter(e, el, 'x') ? 'drop-after' : 'drop-before');
    };
    el.ondrop = (e) => {
      if (!drag || drag.clock === undefined) return;
      e.preventDefault(); e.stopPropagation();
      const from = drag.clock, to = i + (pointerAfter(e, el, 'x') ? 1 : 0);
      drag = null; endDrag(); moveClock(from, to);
    };
    wrap.appendChild(el);
  });
  // dropping in the gap after the last clock (or on "Add region") moves it to the end; also scrolls the row near its edges
  wrap.ondragover = (e) => {
    if (!drag || drag.clock === undefined) return;
    e.preventDefault();
    const r = wrap.getBoundingClientRect();
    if (e.clientX < r.left + 70) wrap.scrollLeft -= 18; else if (e.clientX > r.right - 70) wrap.scrollLeft += 18;
  };
  wrap.ondrop = (e) => {
    if (!drag || drag.clock === undefined) return;
    e.preventDefault();
    const from = drag.clock; drag = null; endDrag(); moveClock(from, state.clocks.length);
  };
  const add = document.createElement('button');
  add.className = 'clock add'; add.title = 'Add a region';
  add.innerHTML = `<span class="plus">${IC.plus}</span><span>Add region</span>`;
  add.onclick = addClock;
  wrap.appendChild(add);
  tick();
}

function offsetLabel(tz, now) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
    .formatToParts(now).find((p) => p.type === 'timeZoneName');
  return part ? part.value.replace('GMT', 'UTC') : 'UTC';
}

function tick() {
  const now = new Date();
  document.querySelectorAll('.clock:not(.add)').forEach((el) => {
    const c = state.clocks[el.dataset.i];
    if (!c) return;
    try {
      const p = {};
      new Intl.DateTimeFormat('en-GB', { timeZone: c.tz, hourCycle: 'h23', hour: 'numeric', minute: 'numeric', second: 'numeric' })
        .formatToParts(now).forEach((x) => { p[x.type] = x.value; });
      const h = Number(p.hour) % 24, m = Number(p.minute), s = Number(p.second);

      el.querySelector('.hh').setAttribute('transform', `rotate(${(h % 12) * 30 + m * 0.5} 50 50)`);
      el.querySelector('.mh').setAttribute('transform', `rotate(${m * 6 + s * 0.1} 50 50)`);
      el.querySelector('.sh').setAttribute('transform', `rotate(${s * 6} 50 50)`);
      el.classList.toggle('night', h < 6 || h >= 18);

      // h:mm:ss, with a small AM/PM beside it in 12-hour mode
      const two = (n) => String(n).padStart(2, '0');
      el.querySelector('.hms').textContent = state.hour12 ? `${h % 12 || 12}:${two(m)}:${two(s)}` : `${two(h)}:${two(m)}:${two(s)}`;
      el.querySelector('.ampm').textContent = state.hour12 ? (h < 12 ? 'AM' : 'PM') : '';
      const d = now.toLocaleDateString([], { timeZone: c.tz, weekday: 'short', day: 'numeric', month: 'short' });
      el.querySelector('.date').textContent = `${d} · ${offsetLabel(c.tz, now)}`;
    } catch {
      el.querySelector('.hms').textContent = '—';
      el.querySelector('.ampm').textContent = '';
      el.querySelector('.date').textContent = 'Invalid timezone';
    }
  });
}

// ---------- timezone search ----------
let TZ_INDEX;
function tzIndex() {
  if (TZ_INDEX) return TZ_INDEX;
  const ids = ['UTC', ...(Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [])];
  const now = new Date();
  TZ_INDEX = [...new Set(ids)].map((id) => {
    const city = id.split('/').pop().replace(/_/g, ' ');
    let long = '', off = 'UTC';
    try {
      long = new Intl.DateTimeFormat('en-US', { timeZone: id, timeZoneName: 'long' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value || '';
      off = offsetLabel(id, now);
    } catch {}
    const hay = [id.replace(/[_/]/g, ' '), long, off, off.replace('UTC', 'GMT'), off.replace('UTC', ''), TZ_KEYWORDS[id] || ''].join(' ').toLowerCase();
    return { id, city, long, off, hay, popular: id in TZ_KEYWORDS };
  });
  return TZ_INDEX;
}

// Every word you type must appear somewhere in the zone's id, long name, offset or keywords.
function searchTz(q) {
  const all = tzIndex();
  const toks = q.toLowerCase().split(/[\s,/]+/).filter(Boolean);
  if (!toks.length) return all.filter((z) => z.popular).sort((a, b) => a.city.localeCompare(b.city)).slice(0, 60);
  const hits = [];
  for (const z of all) {
    if (!toks.every((t) => z.hay.includes(t))) continue;
    const city = z.city.toLowerCase();
    const kw = (TZ_KEYWORDS[z.id] || '').split(' ');
    const offs = [z.off.toLowerCase(), z.off.toLowerCase().replace('utc', 'gmt'), z.off.toLowerCase().replace('utc', '')];
    // best: every word is a whole keyword / exact city / exact offset; then city prefix; then city contains
    const exact = toks.every((t) => kw.includes(t) || city === t || offs.includes(t));
    const score = exact ? 0 : toks.every((t) => city.startsWith(t)) ? 1 : toks.every((t) => city.includes(t)) ? 2 : z.popular ? 3 : 4;
    hits.push([score, z]);
  }
  return hits.sort((a, b) => a[0] - b[0] || a[1].city.localeCompare(b[1].city)).slice(0, 60).map((h) => h[1]);
}

function tzPicker(f) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  wrap.innerHTML = `<span></span><input name="${f.name}" autocomplete="off" required placeholder="Search city, country, IST, +5:30…"><div class="tz-results" role="listbox"></div>`;
  wrap.querySelector('span').textContent = f.label;
  const input = wrap.querySelector('input'), res = wrap.querySelector('.tz-results');
  let shown = [], active = 0;
  const now = new Date();

  const pick = (z) => { input.value = z.id; res.innerHTML = ''; shown = []; };
  const paint = () => {
    res.querySelectorAll('.tz-row').forEach((r, i) => r.classList.toggle('active', i === active));
    res.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  };
  const render = () => {
    shown = searchTz(input.value); active = 0; res.innerHTML = '';
    if (!shown.length) { res.innerHTML = '<div class="tz-none">No matching zone</div>'; return; }
    shown.forEach((z) => {
      const row = document.createElement('div');
      row.className = 'tz-row'; row.setAttribute('role', 'option');
      const time = new Intl.DateTimeFormat([], { timeZone: z.id, hour: '2-digit', minute: '2-digit', hour12: state.hour12 }).format(now);
      row.innerHTML = '<div class="tz-main"><b></b><small></small></div><div class="tz-side"><span></span><small></small></div>';
      row.querySelector('b').textContent = z.city;
      row.querySelector('.tz-main small').textContent = z.long ? `${z.id} · ${z.long}` : z.id;
      row.querySelector('.tz-side span').textContent = time;
      row.querySelector('.tz-side small').textContent = z.off;
      row.onmousedown = (e) => { e.preventDefault(); pick(z); };   // mousedown: before the input loses focus
      res.appendChild(row);
    });
    paint();
  };
  input.oninput = render;
  input.onfocus = render;
  input.onkeydown = (e) => {
    if (e.key === 'ArrowDown' && shown.length) { e.preventDefault(); active = Math.min(active + 1, shown.length - 1); paint(); }
    else if (e.key === 'ArrowUp' && shown.length) { e.preventDefault(); active = Math.max(active - 1, 0); paint(); }
    else if (e.key === 'Enter' && shown.length) { e.preventDefault(); pick(shown[active]); }
  };
  setTimeout(render, 0);
  return wrap;
}

async function addClock() {
  const r = await ask('Add region', [
    { name: 'tz', label: 'Search timezone', tz: true },
    { name: 'label', label: 'Label (optional)', placeholder: 'e.g. Dubai office' }
  ], { ok: 'Add' });
  if (!r) return;
  let tz = r.tz;
  try { new Intl.DateTimeFormat([], { timeZone: tz }); }
  catch {
    const best = searchTz(tz)[0];          // typed "tokyo" but never picked: use the best match
    if (!best) return toast('Unknown timezone: ' + tz);
    tz = best.id;
  }
  state.clocks.push({ tz, label: r.label || tz.split('/').pop().replace(/_/g, ' ') });
  save(); renderClocks();
}

// ---------- bookmarks ----------
function faviconUrl(url) {
  if (hasChrome && chrome.runtime?.id) {
    return `chrome-extension://${chrome.runtime.id}/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`;
  }
  try { return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(new URL(url).hostname)}&sz=32`; }
  catch { return ''; }
}
function normalizeUrl(u) {
  u = (u || '').trim();
  if (!u) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
  try { return new URL(u).href; } catch { return ''; }
}

// How many columns fit: cards are at least 280px wide with an 18px gap.
function columnCount() {
  const w = $('groups').clientWidth;
  return Math.max(1, Math.floor((w + 18) / (280 + 18)));
}
let laidOutCols = 0;

// Which column each group is drawn in. A group the user has positioned has a saved `col`; the others fill the
// emptiest column in order, which on untouched data is the same left-to-right round-robin as before.
let colOfGroup = new Map();
function assignColumns(n) {
  const counts = Array(n).fill(0), colOf = new Map();
  state.groups.forEach((g) => { if (Number.isInteger(g.col)) { colOf.set(g.id, g.col % n); counts[g.col % n]++; } });
  state.groups.forEach((g) => {
    if (colOf.has(g.id)) return;
    const c = counts.indexOf(Math.min(...counts));
    colOf.set(g.id, c); counts[c]++;
  });
  return colOf;
}

// Move a group card: before/after another card (targetId), or to the bottom of a column (targetId null).
function moveGroup(srcId, targetId, after, colIdx) {
  const arr = state.groups;
  const g = arr.find((x) => x.id === srcId);
  if (!g) return;
  arr.forEach((x) => { if (colOfGroup.has(x.id)) x.col = colOfGroup.get(x.id); });   // freeze the layout the user sees, so only g changes column
  arr.splice(arr.indexOf(g), 1);
  const t = targetId && arr.find((x) => x.id === targetId);
  if (t) { g.col = t.col; arr.splice(arr.indexOf(t) + (after ? 1 : 0), 0, g); }
  else { g.col = colIdx ?? g.col; arr.push(g); }
  save(); renderGroups();
}

function renderGroups() {
  const wrap = $('groups');
  wrap.innerHTML = '';
  const n = laidOutCols = columnCount();
  const colOf = colOfGroup = assignColumns(n);
  const cols = Array.from({ length: n }, (_, ci) => {
    const c = document.createElement('div'); c.className = 'col'; wrap.appendChild(c);
    // a group card dropped on the empty space of a column goes to the bottom of that column
    c.ondragover = (e) => { if (drag?.group) { e.preventDefault(); clearMarks(); c.classList.add('col-over'); } };
    c.ondragleave = (e) => { if (!c.contains(e.relatedTarget)) c.classList.remove('col-over'); };
    c.ondrop = (e) => {
      if (!drag?.group) return;
      e.preventDefault();
      const id = drag.group; drag = null; endDrag(); moveGroup(id, null, false, ci);
    };
    return c;
  });
  const q = filter.toLowerCase();
  let shown = 0;

  state.groups.forEach((g, gi) => {
    const items = g.items.filter((b) => !q || b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q));
    if (q && !items.length) return;
    shown++;

    const el = document.createElement('section');
    el.className = 'group' + (g.collapsed && !q ? ' collapsed' : '');
    el.style.setProperty('--c', colorOf(g, gi));
    el.innerHTML = `
      <div class="group-head" title="Drag to move this group">
        <span class="grip">${IC.grip}</span>
        <span class="chip"></span>
        <h2 title="Click to collapse"></h2>
        <span class="count"></span>
        <button class="ghost open" title="Open all in tabs" aria-label="Open all in tabs">${IC.all}</button>
        <button class="ghost edit" title="Edit group" aria-label="Edit group">${IC.edit}</button>
        <button class="ghost del" title="Delete group" aria-label="Delete group">${IC.del}</button>
      </div>
      <div class="items"></div>
      <button class="add-bm">${IC.plus}<span>Add bookmark</span></button>`;
    el.querySelector('.chip').textContent = (g.name.trim()[0] || '•').toUpperCase();
    el.querySelector('h2').textContent = g.name;
    el.style.setProperty('--i', shown - 1);                 // stagger the entrance animation
    el.querySelector('.count').textContent = g.items.length;
    el.querySelector('h2').onclick = () => { g.collapsed = !g.collapsed; save(); renderGroups(); };
    el.querySelector('.open').onclick = () => g.items.forEach((b) => window.open(b.url, '_blank'));
    el.querySelector('.edit').onclick = async () => {
      const r = await ask('Edit group', [{ name: 'name', label: 'Name', value: g.name, required: true }, { name: 'color', colors: true, value: colorOf(g, gi) }]);
      if (r) { g.name = r.name; if (r.color) g.color = r.color; save(); renderGroups(); }
    };
    el.querySelector('.del').onclick = async () => {
      if (await confirmBox('Delete group?', `"${g.name}" and its ${g.items.length} bookmark(s) will be removed.`, 'Delete')) {
        state.groups = state.groups.filter((x) => x !== g); save(); renderGroups();
      }
    };
    el.querySelector('.add-bm').onclick = () => addBookmark(g);

    const box = el.querySelector('.items');
    items.forEach((b) => box.appendChild(bookmarkEl(g, b)));

    // drag the card by its header to any column / position
    const head = el.querySelector('.group-head');
    head.draggable = true;
    head.ondragstart = (e) => {
      drag = { group: g.id };
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', g.name);
      try { e.dataTransfer.setDragImage(el, 28, 24); } catch { /* keep the default image */ }
      setTimeout(() => el.classList.add('dragging'), 0);     // after the browser has taken the drag image
    };
    head.ondragend = () => { drag = null; endDrag(); };

    el.ondragover = (e) => {
      if (drag?.group) {
        e.preventDefault(); e.stopPropagation(); clearMarks();
        if (drag.group !== g.id) el.classList.add(pointerAfter(e, el, 'y') ? 'drop-after' : 'drop-before');
        return;
      }
      if (drag && (drag.tab || drag.bid)) { e.preventDefault(); el.classList.add('over'); }
    };
    el.ondragleave = (e) => { if (!el.contains(e.relatedTarget)) el.classList.remove('over'); };
    el.ondrop = (e) => {
      e.preventDefault(); el.classList.remove('over');
      if (!drag) return;
      if (drag.group) {
        e.stopPropagation();
        const id = drag.group, after = pointerAfter(e, el, 'y'); drag = null; endDrag();
        if (id !== g.id) moveGroup(id, g.id, after);
        return;
      }
      if (!(drag.tab || drag.bid)) return;
      if (drag.tab) {
        const { title, url } = drag.tab; drag = null;
        if (g.items.some((b) => b.url === url)) return toast(`Already in "${g.name}"`);
        const t = e.target.closest('.bm');
        const at = t ? g.items.findIndex((x) => x.id === t.dataset.id) : -1;
        const item = { id: uid(), title, url };
        if (at >= 0) g.items.splice(at, 0, item); else g.items.push(item);
        save(); renderGroups(); renderTabs();
        return toast(`Saved to "${g.name}"`);
      }
      const src = state.groups.find((x) => x.id === drag.gid);
      const idx = src.items.findIndex((x) => x.id === drag.bid);
      if (idx < 0) return;
      const [moved] = src.items.splice(idx, 1);
      const target = e.target.closest('.bm');
      const ti = target ? g.items.findIndex((x) => x.id === target.dataset.id) : -1;
      if (ti >= 0) g.items.splice(ti, 0, moved); else g.items.push(moved);
      drag = null; save(); renderGroups();
    };
    cols[colOf.get(g.id)].appendChild(el);
  });

  if (!shown) wrap.innerHTML = `<div class="empty">${q ? 'No matches.' : 'No groups yet. Click “＋ Group”.'}</div>`;
}

function bookmarkEl(g, b) {
  const el = document.createElement('div');
  el.className = 'bm';
  el.draggable = true;
  el.dataset.id = b.id;
  el.innerHTML = `<span class="fav"><img alt=""></span><a></a><span class="tools"><button class="ghost newtab" title="Open in new tab" aria-label="Open in new tab">${IC.open}</button><button class="ghost edit" title="Edit" aria-label="Edit">${IC.edit}</button><button class="ghost del" title="Delete" aria-label="Delete">${IC.del}</button></span>`;
  el.querySelector('img').src = faviconUrl(b.url);
  const a = el.querySelector('a');
  a.href = b.url; a.textContent = b.title; a.title = b.url;
  el.querySelector('.newtab').onclick = (e) => {
    e.stopPropagation();
    if (hasChrome && chrome.tabs) chrome.tabs.create({ url: b.url });
    else window.open(b.url, '_blank', 'noopener');
  };
  el.querySelector('.edit').onclick = async () => {
    const r = await ask('Edit bookmark', [{ name: 'title', label: 'Title', value: b.title }, { name: 'url', label: 'URL', value: b.url, required: true }]);
    if (!r) return;
    const url = normalizeUrl(r.url); if (!url) return toast('Invalid URL');
    b.title = r.title || url; b.url = url; save(); renderGroups();
  };
  el.querySelector('.del').onclick = () => { g.items = g.items.filter((x) => x !== b); save(); renderGroups(); };
  el.ondragstart = () => { drag = { gid: g.id, bid: b.id }; el.classList.add('dragging'); };
  el.ondragend = () => { drag = null; el.classList.remove('dragging'); };
  return el;
}

async function addBookmark(g) {
  const r = await ask('Add bookmark', [
    { name: 'url', label: 'URL', placeholder: 'https://', required: true },
    { name: 'title', label: 'Title (optional)' }
  ], { ok: 'Add' });
  if (!r) return;
  const url = normalizeUrl(r.url); if (!url) return toast('Invalid URL');
  g.items.push({ id: uid(), title: r.title || new URL(url).hostname, url });
  save(); renderGroups();
}

async function addGroup() {
  const r = await ask('New group', [{ name: 'name', label: 'Name', required: true }, { name: 'color', colors: true, value: COLORS[state.groups.length % COLORS.length] }], { ok: 'Create' });
  if (r) { state.groups.push({ id: uid(), name: r.name, color: r.color, items: [] }); save(); renderGroups(); }
}

// ---------- open tabs side panel ----------
// Preview fallback (no chrome.tabs): a few sample tabs so the UI can be checked.
const SAMPLE_TABS = [
  { id: 1, windowId: 1, title: 'GitHub', url: 'https://github.com/' },
  { id: 2, windowId: 1, title: 'MDN Web Docs', url: 'https://developer.mozilla.org/' },
  { id: 3, windowId: 2, title: 'YouTube', url: 'https://www.youtube.com/' }
];
let tabsCache = [];
let tabFilter = '';

async function loadTabs() {
  if (hasChrome && chrome.tabs) tabsCache = await chrome.tabs.query({});
  else tabsCache = SAMPLE_TABS;
  renderTabs();
}

function renderTabs() {
  const list = $('tabList');
  if ($('tabPanel').hidden) return;
  const own = hasChrome && chrome.runtime?.id ? `chrome-extension://${chrome.runtime.id}/` : '';
  const q = tabFilter.toLowerCase();
  const saved = new Set(state.groups.flatMap((g) => g.items.map((b) => b.url)));
  const tabs = tabsCache.filter((t) => t.url && !t.url.startsWith(own || '\0') && !/^chrome:\/\/newtab/.test(t.url)
    && (!q || (t.title || '').toLowerCase().includes(q) || t.url.toLowerCase().includes(q)));

  $('tabCount').textContent = `(${tabs.length})`;
  list.innerHTML = '';
  const wins = [...new Set(tabs.map((t) => t.windowId))];
  wins.forEach((w, wi) => {
    if (wins.length > 1) {
      const lab = document.createElement('div');
      lab.className = 'win-label'; lab.textContent = `Window ${wi + 1}`;
      list.appendChild(lab);
    }
    tabs.filter((t) => t.windowId === w).forEach((t) => {
      const title = t.title || t.url;
      const el = document.createElement('div');
      el.className = 'tab' + (saved.has(t.url) ? ' saved' : '');
      el.draggable = true;
      el.innerHTML = '<span class="fav"><img alt=""></span><div class="meta"><div class="t"></div><div class="u"></div></div><button class="ghost" title="Switch to this tab">↗</button>';
      el.querySelector('img').src = faviconUrl(t.url);
      el.querySelector('.t').textContent = title;
      el.querySelector('.u').textContent = t.url.replace(/^https?:\/\//, '');
      el.title = t.url;
      el.querySelector('.ghost').onclick = () => {
        if (hasChrome && chrome.tabs) { chrome.tabs.update(t.id, { active: true }); chrome.windows.update(t.windowId, { focused: true }); }
      };
      el.ondragstart = (e) => {
        drag = { tab: { title, url: t.url } };
        e.dataTransfer.effectAllowed = 'copy';
        e.dataTransfer.setData('text/plain', t.url);
        el.classList.add('dragging');
      };
      el.ondragend = () => { drag = null; el.classList.remove('dragging'); };
      list.appendChild(el);
    });
  });
  if (!tabs.length) list.innerHTML = '<div class="empty">No tabs found.</div>';
}

function setTabPanel(open) {
  $('tabPanel').hidden = !open;
  document.body.classList.toggle('panel-open', open);
  if (open) loadTabs();
}

function setupTabPanel() {
  $('tabsBtn').onclick = (e) => { e.stopPropagation(); setTabPanel($('tabPanel').hidden); };
  $('tabsClose').onclick = () => setTabPanel(false);
  new MutationObserver(() => $('tabsBtn').classList.toggle('on', !$('tabPanel').hidden))
    .observe($('tabPanel'), { attributes: true, attributeFilter: ['hidden'] });   // highlight the button while the panel is open
  $('tabFilter').oninput = (e) => { tabFilter = e.target.value.trim(); renderTabs(); };
  if (hasChrome && chrome.tabs) {
    // keep the list live while the panel is open
    const refresh = () => { if (!$('tabPanel').hidden) loadTabs(); };
    ['onCreated', 'onRemoved', 'onUpdated', 'onMoved', 'onAttached', 'onDetached'].forEach((ev) => chrome.tabs[ev].addListener(refresh));
  }
}

// One group per Chrome folder that directly contains bookmarks.
// Nested folders become "Parent / Child". Re-importing skips URLs already in a group of the same name.
async function importChromeBookmarks() {
  if (!(hasChrome && chrome.bookmarks)) return toast('Chrome bookmarks are only available when running as an extension.');
  const [root] = await chrome.bookmarks.getTree();
  const found = [];
  const walk = (node, path) => {
    const own = [];
    for (const c of node.children || []) {
      if (c.url) {
        if (/^https?:|^file:|^chrome:|^ftp:/i.test(c.url)) own.push({ title: c.title || c.url, url: c.url });
      } else walk(c, [...path, c.title].filter(Boolean));
    }
    if (own.length) found.push({ name: path.join(' / ') || 'Bookmarks', items: own });
  };
  for (const top of root.children || []) walk(top, [top.title]);

  const total = found.reduce((n, f) => n + f.items.length, 0);
  if (!total) return toast('No Chrome bookmarks found.');
  if (!(await confirmBox('Import Chrome bookmarks?', `${total} bookmarks in ${found.length} groups, added to the space "${space().name}". Existing groups are kept and duplicates are skipped.`, 'Import'))) return;

  let added = 0;
  for (const f of found) {
    let g = state.groups.find((x) => x.name === f.name);
    if (!g) { g = { id: uid(), name: f.name, color: COLORS[state.groups.length % COLORS.length], items: [] }; state.groups.push(g); }
    const have = new Set(g.items.map((b) => b.url));
    for (const b of f.items) {
      if (have.has(b.url)) continue;
      g.items.push({ id: uid(), title: b.title, url: b.url });
      have.add(b.url); added++;
    }
  }
  save(); renderGroups();
  toast(`Imported ${added} new bookmarks.`);
}

// ---------- spaces ----------
// Each space keeps its own clocks, groups and wallpaper.
const spaceIcon = (s) => Array.from(s.icon || '')[0] || (s.name.trim()[0] || '•').toUpperCase();

// The header button shows the current space; its dropdown lists every space.
// Click a row to switch, use the row's pencil / bin to rename or delete, drag rows to reorder,
// or drag a bookmark / open tab / group card over the button and drop it on a space to move it there.
let spacePopByDrag = false;
function setSpacePop(open, byDrag = false) {
  const pop = $('spacePop');
  if (!open && pop.hidden) return;
  pop.hidden = !open;
  spacePopByDrag = open && byDrag;
  $('spaceBtn').setAttribute('aria-expanded', String(open));
  $('spaceBtn').classList.toggle('open', open);
}

function renderSpaces() {
  const act = space();
  const btn = $('spaceBtn');
  btn.querySelector('.sico').textContent = spaceIcon(act);
  btn.querySelector('.sname').textContent = act.name;

  const pop = $('spacePop');
  pop.innerHTML = '<div class="pop-title">Spaces</div>';
  root.spaces.forEach((s, i) => {
    const row = document.createElement('div');
    row.className = 'srow' + (s.id === root.active ? ' active' : '');
    row.setAttribute('role', 'menuitemradio'); row.setAttribute('aria-checked', s.id === root.active);
    row.tabIndex = 0; row.draggable = true; row.dataset.id = s.id;
    row.title = `${s.name}${i < 9 ? `  (Alt+${i + 1})` : ''}`;
    const marks = s.groups.reduce((n, g) => n + g.items.length, 0);
    row.innerHTML = `<span class="sico"></span>
      <span class="sinfo"><b class="sname"></b><small></small></span>
      <span class="stools"><button class="ghost keep" title="Rename or change icon" aria-label="Edit space">${IC.edit}</button><button class="ghost keep del" title="Delete space" aria-label="Delete space">${IC.del}</button></span>
      <span class="scheck">${IC.check}</span>`;
    row.querySelector('.sico').textContent = spaceIcon(s);
    row.querySelector('.sname').textContent = s.name;
    row.querySelector('small').textContent = `${marks} bookmark${marks === 1 ? '' : 's'} · ${s.clocks.length} region${s.clocks.length === 1 ? '' : 's'}`;
    const [editBtn, delBtn] = row.querySelectorAll('.stools button');
    editBtn.onclick = (e) => { e.stopPropagation(); setSpacePop(false); editSpace(s); };
    delBtn.onclick = (e) => { e.stopPropagation(); setSpacePop(false); deleteSpace(s); };
    row.onclick = () => { setSpacePop(false); switchSpace(s.id); };
    row.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); } };

    row.ondragstart = (e) => { drag = { space: s.id }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.name); setTimeout(() => row.classList.add('dragging'), 0); };
    row.ondragend = () => { drag = null; row.classList.remove('dragging'); };
    row.ondragover = (e) => {
      if (!drag || drag.clock !== undefined) return;
      if (drag.space ? drag.space !== s.id : s.id !== root.active) { e.preventDefault(); row.classList.add('over'); }
    };
    row.ondragleave = (e) => { if (!row.contains(e.relatedTarget)) row.classList.remove('over'); };
    row.ondrop = (e) => {
      e.preventDefault(); row.classList.remove('over');
      if (!drag) return;
      if (drag.space) {                                   // reorder the list
        const from = root.spaces.findIndex((x) => x.id === drag.space);
        const [moved] = root.spaces.splice(from, 1);
        root.spaces.splice(root.spaces.findIndex((x) => x.id === s.id) + (from < i ? 1 : 0), 0, moved);
        drag = null; save(); renderSpaces(); return;
      }
      if (drag.clock !== undefined || s.id === root.active) return;   // clocks stay in their space; dropping on the current space does nothing
      if (drag.group) {                                   // move a whole group card to another space
        const gi = state.groups.findIndex((x) => x.id === drag.group);
        drag = null; setSpacePop(false);
        if (gi < 0) return;
        const [mg] = state.groups.splice(gi, 1);
        delete mg.col;                                    // let it find a free column in its new space
        s.groups.push(mg);
        save(); renderGroups(); renderSpaces();
        return toast(`Moved "${mg.name}" to "${s.name}"`);
      }
      let item;
      if (drag.tab) item = { id: uid(), title: drag.tab.title, url: drag.tab.url };
      else {
        const src = state.groups.find((x) => x.id === drag.gid);
        const idx = src ? src.items.findIndex((x) => x.id === drag.bid) : -1;
        if (idx < 0) { drag = null; return; }
        [item] = src.items.splice(idx, 1);
      }
      let g = s.groups[0];
      if (!g) { g = { id: uid(), name: 'Favorites', color: COLORS[0], items: [] }; s.groups.push(g); }
      const dupe = g.items.some((b) => b.url === item.url);
      if (!dupe) g.items.push(item);
      drag = null; setSpacePop(false); save(); renderGroups(); renderTabs(); renderSpaces();
      toast(dupe ? `Already in "${s.name}"` : `Moved to "${s.name}" (${g.name})`);
    };
    pop.appendChild(row);
  });
  const add = document.createElement('button');
  add.className = 'srow-add';
  add.innerHTML = `${IC.plus}<span>New space</span>`;
  add.onclick = (e) => { e.stopPropagation(); setSpacePop(false); addSpace(); };
  pop.appendChild(add);
}

function switchSpace(id) {
  if (id === root.active || !root.spaces.some((s) => s.id === id)) return;
  root.active = id; save();
  filter = ''; $('search').value = '';
  applyTheme(); renderSpaces(); renderClocks(); renderGroups(); renderTabs(); renderNotes();
  const wrap = document.querySelector('.wrap');                    // quick fade-in of the new space's content
  wrap.classList.remove('swap'); void wrap.offsetWidth; wrap.classList.add('swap');
  setTimeout(() => wrap.classList.remove('swap'), 700);
}

async function addSpace() {
  const r = await ask('New space', [
    { name: 'name', label: 'Name', placeholder: 'Work, Personal, Research…', required: true },
    { name: 'icon', label: 'Icon (optional emoji)', placeholder: '💼' }
  ], { ok: 'Create', message: 'A space has its own bookmarks, regions and wallpaper. It starts with a copy of your current regions.' });
  if (!r) return;
  const sp = newSpace(r.name, { icon: Array.from(r.icon || '')[0] || '', clocks: structuredClone(state.clocks), bg: (state.bg + 3) % WALLS.length });
  root.spaces.push(sp);
  save(); renderSpaces();
  switchSpace(sp.id);
  toast(`Space "${sp.name}" created.`);
}

async function editSpace(s) {
  const r = await ask('Edit space', [
    { name: 'name', label: 'Name', value: s.name, required: true },
    { name: 'icon', label: 'Icon (optional emoji)', value: s.icon || '', placeholder: '💼' }
  ]);
  if (!r) return;
  s.name = r.name; s.icon = Array.from(r.icon || '')[0] || '';
  save(); renderSpaces();
}

async function deleteSpace(s) {
  if (root.spaces.length < 2) return toast('You need at least one space.');
  const marks = s.groups.reduce((n, g) => n + g.items.length, 0);
  if (!(await confirmBox('Delete space?', `"${s.name}" with its ${s.groups.length} group(s), ${marks} bookmark(s), regions and wallpaper will be removed. This cannot be undone.`, 'Delete'))) return;
  const i = root.spaces.findIndex((x) => x.id === s.id);
  root.spaces.splice(i, 1);
  root.active = (root.spaces[i] || root.spaces[i - 1]).id;
  save(); applyTheme(); renderSpaces(); renderClocks(); renderGroups(); renderTabs(); renderNotes();
}

// ---------- wiring ----------
function setupHeader() {
  const pop = $('moreMenu');
  $('moreBtn').onclick = (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; $('wallPop').hidden = true; setSpacePop(false); };
  document.addEventListener('click', () => { pop.hidden = true; $('wallPop').hidden = true; setSpacePop(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { pop.hidden = true; $('wallPop').hidden = true; setSpacePop(false); } });

  // spaces dropdown
  $('spaceBtn').onclick = (e) => { e.stopPropagation(); const open = $('spacePop').hidden; pop.hidden = true; $('wallPop').hidden = true; setSpacePop(open); };
  $('spacePop').onclick = (e) => e.stopPropagation();        // clicks on its title / padding keep it open
  // dragging a bookmark, tab or group card over the button opens the list so it can be dropped on a space
  $('spaceBtn').ondragover = (e) => {
    if (drag && drag.clock === undefined && !drag.space && $('spacePop').hidden) { e.preventDefault(); setSpacePop(true, true); }
  };
  document.addEventListener('dragend', () => { if (spacePopByDrag) setSpacePop(false); });

  $('addGroup').onclick = addGroup;
  $('themeBtn').onclick = () => { state.theme = { auto: 'light', light: 'dark', dark: 'auto' }[state.theme]; save(); applyTheme(); };
  $('bgBtn').onclick = (e) => {
    e.stopPropagation();
    const pop = $('wallPop');
    pop.hidden = !pop.hidden;
    if (!pop.hidden) { renderWallPicker(); $('moreMenu').hidden = true; setSpacePop(false); }
  };
  $('wallPop').onclick = (e) => e.stopPropagation();      // clicking inside keeps it open
  $('wallFile').onchange = (e) => { setWallImage(e.target.files[0]); e.target.value = ''; };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

  $('search').oninput = (e) => { filter = e.target.value.trim(); renderGroups(); };
  $('search').closest('.search-box').onclick = () => $('search').focus();   // clicking the icon opens it, too
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('search').focus(); $('search').select(); }
    if (e.altKey && !e.ctrlKey && !e.metaKey && /^[1-9]$/.test(e.key) && root.spaces[+e.key - 1]) { e.preventDefault(); switchSpace(root.spaces[+e.key - 1].id); }   // Alt+1..9
    if (e.key === 'Escape' && document.activeElement === $('search')) { $('search').value = ''; filter = ''; renderGroups(); $('search').blur(); }
  });

  $('chromeImport').onclick = importChromeBookmarks;
  $('toggle24').onclick = () => {
    state.hour12 = !state.hour12; save(); tick(); syncMenu();
  };
  $('exportBtn').onclick = () => {
    const blob = new Blob([JSON.stringify(root, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'world-tab-backup.json'; a.click();
    URL.revokeObjectURL(a.href);
  };
  $('importBtn').onclick = () => $('importFile').click();
  $('importFile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const isSpaces = Array.isArray(data.spaces) && data.spaces.length;
      const isOld = Array.isArray(data.groups) && Array.isArray(data.clocks);   // backup from before spaces existed
      if (!isSpaces && !isOld) throw 0;
      const n = isSpaces ? data.spaces.length : 1;
      if (!(await confirmBox('Restore backup?', `This replaces all your current spaces, clocks and bookmarks with the ${n} space${n > 1 ? 's' : ''} in this file.`, 'Replace'))) return;
      const photos = new Map(root.spaces.filter((s) => s.wallImage).map((s) => [s.id, s.wallImage]));
      root = normalize(data);
      // backups leave wallpaper photos out: keep the ones we already have for the same space
      root.spaces.forEach((s) => { if (!s.wallImage && photos.has(s.id)) { s.wallImage = photos.get(s.id); s.wallKind = data.spaces?.find((x) => x.id === s.id)?.wallKind || s.wallKind; } });
      save(); init();
    } catch { toast('Not a valid World Tab backup file.'); }
    e.target.value = '';
  };

}
function syncMenu() { $('toggle24').textContent = state.hour12 ? 'Switch to 24-hour clock' : 'Switch to 12-hour clock'; }

function init() {
  applyTheme(); renderGreeting(); syncMenu();
  renderSpaces(); renderClocks(); renderGroups(); renderNotes();
}

(async () => {
  await load();
  setupHeader();
  setupNotes();
  setupTabPanel();
  setupBackup();
  // Re-flow only when the number of columns changes (window resized, side panel opened/closed).
  new ResizeObserver(() => { if (columnCount() !== laidOutCols) renderGroups(); }).observe($('groups'));
  init();
  warnIfEmpty();
  setTimeout(() => document.body.classList.remove('boot'), 1500);   // entrance animation plays only on first load
  setInterval(tick, 1000);
  setInterval(renderGreeting, 60000);
})();
