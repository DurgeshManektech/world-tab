// World Tab background worker: automatic backups to Downloads/WorldTab-Backups.
// Backups rotate through a fixed set of file names (one per weekday, or 4 weekly slots),
// so the folder never grows beyond a handful of files.

const DATA_KEY = 'worldTab';
const SETTINGS_KEY = 'wtBackup';   // { freq: 'daily' | 'weekly' | 'off', last: ms, lastName, lastError }
const DAY = 864e5;
const INTERVAL = { daily: DAY, weekly: 7 * DAY };
const FOLDER = 'WorldTab-Backups';

async function getSettings() {
  const s = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY] || {};
  return { freq: 'daily', last: 0, ...s };
}
async function putSettings(patch) {
  const s = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ [SETTINGS_KEY]: s });
  return s;
}

function waitForDownload(id, ms = 15000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => { chrome.downloads.onChanged.removeListener(on); resolve('timeout'); }, ms);
    const on = (d) => {
      if (d.id !== id || !d.state) return;
      if (d.state.current === 'complete' || d.state.current === 'interrupted') {
        clearTimeout(timer); chrome.downloads.onChanged.removeListener(on); resolve(d.state.current);
      }
    };
    chrome.downloads.onChanged.addListener(on);
  });
}

// force = true for "Back up now" (ignores schedule and the Off setting).
async function backup(force = false) {
  const settings = await getSettings();
  if (!force) {
    if (settings.freq === 'off') return { skipped: 'off' };
    if (Date.now() - settings.last < INTERVAL[settings.freq]) return { skipped: 'not due' };
  }

  const data = (await chrome.storage.local.get(DATA_KEY))[DATA_KEY];
  // v2 data has spaces; older data has groups at the top level
  const spaces = Array.isArray(data?.spaces) ? data.spaces : [data || {}];
  const count = spaces.reduce((n, s) => n + (s.groups || []).reduce((m, g) => m + (g.items?.length || 0), 0), 0);
  // Never write a backup of an empty state: it could replace a good one with nothing.
  if (!count) return { skipped: 'empty' };

  const now = new Date();
  const slot = force ? 'manual'
    : settings.freq === 'weekly' ? `weekly-week${Math.floor(Date.now() / (7 * DAY)) % 4 + 1}`
    : `daily-${now.toLocaleDateString('en-US', { weekday: 'short' })}`;
  const filename = `${FOLDER}/world-tab-${slot}.json`;
  // a wallpaper photo is large and easy to pick again: leave it out
  const noPhoto = ({ wallImage, ...rest }) => rest;
  const backupData = Array.isArray(data.spaces) ? { ...data, spaces: data.spaces.map(noPhoto) } : noPhoto(data);
  const json = JSON.stringify({ app: 'world-tab', exportedAt: now.toISOString(), ...backupData }, null, 2);

  try {
    const id = await chrome.downloads.download({
      url: 'data:application/json;charset=utf-8,' + encodeURIComponent(json),
      filename, conflictAction: 'overwrite', saveAs: false
    });
    const state = await waitForDownload(id);
    if (state !== 'complete') throw new Error('Download ' + state);
    await putSettings({ last: Date.now(), lastName: filename, lastCount: count, lastError: '' });
    return { ok: true, filename, count };
  } catch (e) {
    await putSettings({ lastError: String(e.message || e) });
    return { error: String(e.message || e) };
  }
}

async function ensureAlarm() {
  if (!(await chrome.alarms.get('wt-backup'))) chrome.alarms.create('wt-backup', { delayInMinutes: 1, periodInMinutes: 60 });
}

// Clicking the toolbar icon opens a new tab, which World Tab replaces.
chrome.action.onClicked.addListener(() => chrome.tabs.create({}));

// ---------- sticky-note reminders ----------
// Every note with a due time gets one alarm ("wt-note:<id>"). FIRED_KEY remembers which due time was already
// announced, so a reminder shows once; changing a note's time arms it again. It is a separate key on purpose:
// the new tab page rewrites the whole "worldTab" value, and this worker must not race with it.
const FIRED_KEY = 'wtNoteFired';
const NOTE_PREFIX = 'wt-note:';
const SNOOZE_MS = 10 * 60 * 1000;

const noteDone = (n) => n.mode === 'list' && Array.isArray(n.todos) && n.todos.length > 0 && n.todos.every((t) => t.done);
function findNote(data, id) {
  for (const s of Array.isArray(data?.spaces) ? data.spaces : []) {
    const n = (s.notes || []).find((x) => x.id === id);
    if (n) return { n, space: s, spaces: data.spaces.length };
  }
  return null;
}

async function syncNoteAlarms() {
  const store = await chrome.storage.local.get([DATA_KEY, FIRED_KEY]);
  const fired = store[FIRED_KEY] || {};
  const want = new Map();
  for (const s of Array.isArray(store[DATA_KEY]?.spaces) ? store[DATA_KEY].spaces : []) {
    for (const n of s.notes || []) if (n.due && !noteDone(n) && fired[n.id] !== n.due) want.set(NOTE_PREFIX + n.id, n.due);
  }
  const have = (await chrome.alarms.getAll()).filter((a) => a.name.startsWith(NOTE_PREFIX));
  for (const a of have) {
    const due = want.get(a.name);
    if (due === undefined || (due > Date.now() && a.scheduledTime !== due)) await chrome.alarms.clear(a.name);   // note gone, finished or moved
  }
  const kept = new Set((await chrome.alarms.getAll()).map((a) => a.name));
  for (const [name, due] of want) if (!kept.has(name)) chrome.alarms.create(name, { when: Math.max(due, Date.now() + 1000) });
}

async function fireNote(id) {
  const store = await chrome.storage.local.get([DATA_KEY, FIRED_KEY]);
  const hit = findNote(store[DATA_KEY], id);
  const fired = store[FIRED_KEY] || {};
  if (!hit || !hit.n.due || noteDone(hit.n) || fired[id] === hit.n.due || hit.n.due > Date.now() + 5000) return;
  fired[id] = hit.n.due;
  const live = new Set(hit.spaces ? (store[DATA_KEY].spaces.flatMap((s) => (s.notes || []).map((n) => n.id))) : []);
  for (const k of Object.keys(fired)) if (!live.has(k)) delete fired[k];          // forget deleted notes
  await chrome.storage.local.set({ [FIRED_KEY]: fired });

  const n = hit.n;
  const lines = n.mode === 'list'
    ? n.todos.filter((t) => !t.done && String(t.t).trim()).map((t) => '• ' + String(t.t).trim())
    : String(n.text || '').trim().split('\n').filter(Boolean);
  const message = (lines.join('\n') || 'Sticky note').slice(0, 300);
  if (!chrome.notifications) return;
  chrome.notifications.create(NOTE_PREFIX + id, {
    type: 'basic', iconUrl: 'icons/icon128.png', priority: 2, requireInteraction: true,
    title: hit.spaces > 1 ? `Reminder · ${hit.space.name}` : 'Reminder',
    message, buttons: [{ title: 'Snooze 10 min' }]
  });
}

async function snoozeNote(id) {
  const data = (await chrome.storage.local.get(DATA_KEY))[DATA_KEY];
  const hit = findNote(data, id);
  if (!hit) return;
  hit.n.due = Date.now() + SNOOZE_MS;
  await chrome.storage.local.set({ [DATA_KEY]: data });                 // onChanged below arms the new alarm
}

if (chrome.notifications) {
  chrome.notifications.onButtonClicked.addListener((nid, i) => {
    if (!nid.startsWith(NOTE_PREFIX)) return;
    if (i === 0) snoozeNote(nid.slice(NOTE_PREFIX.length));
    chrome.notifications.clear(nid);
  });
  chrome.notifications.onClicked.addListener((nid) => {
    if (!nid.startsWith(NOTE_PREFIX)) return;
    chrome.tabs.create({});                                              // opens World Tab, where the note is
    chrome.notifications.clear(nid);
  });
}
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch[DATA_KEY]) syncNoteAlarms(); });

chrome.runtime.onInstalled.addListener(() => { ensureAlarm(); syncNoteAlarms(); });
chrome.runtime.onStartup.addListener(() => { ensureAlarm(); backup(false); syncNoteAlarms(); });
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === 'wt-backup') backup(false);
  else if (a.name.startsWith(NOTE_PREFIX)) fireNote(a.name.slice(NOTE_PREFIX.length));
});

chrome.runtime.onMessage.addListener((msg, _sender, send) => {
  if (msg?.type === 'backupNow') { backup(true).then(send); return true; }
  if (msg?.type === 'backupCheck') { backup(false).then(send); return true; }
});
