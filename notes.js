// Floating sticky notes: drag by the header, resize from the corner, text or checklist,
// optional due time (background.js turns it into a desktop notification).
// Loaded BEFORE newtab.js; it only defines things, and uses newtab.js globals (state, root, save, ask, ...) when called.

const NOTE_COLORS = ['#fff0a6', '#ffcfe1', '#c4f2d4', '#bfe3ff', '#ddd0ff', '#ffd9b8'];
const NOTE_MIN = { w: 190, h: 120 }, NOTE_MAX = { w: 560, h: 680 };
const NIC = {
  bell:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15L6 16zM10 21h4"/></svg>',
  list:  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="4" height="4" rx="1"/><rect x="3.5" y="15" width="4" height="4" rx="1"/><path d="M11 7h9.5M11 12h9.5M11 17h9.5"/></svg>',
  text:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h9"/></svg>',
  drop:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5s6 6.2 6 10.3a6 6 0 0 1-12 0C6 9.7 12 3.5 12 3.5z"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
};
let noteZ = 10, noteSaveTimer = 0;

const clampN = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
const noteHash = (id) => [...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);

// Fills in anything missing, so notes from older data or a hand-edited backup are always safe to render.
function fixNotes(list) {
  return (Array.isArray(list) ? list : []).map((n, i) => ({
    id: n.id || uid(),
    x: Number.isFinite(n.x) ? n.x : 40 + i * 26,
    y: Number.isFinite(n.y) ? n.y : 160 + i * 26,
    w: clampN(Number(n.w) || 232, NOTE_MIN.w, NOTE_MAX.w),
    h: clampN(Number(n.h) || 210, NOTE_MIN.h, NOTE_MAX.h),
    color: NOTE_COLORS.includes(n.color) ? n.color : NOTE_COLORS[0],
    mode: n.mode === 'list' ? 'list' : 'text',
    text: String(n.text || ''),
    todos: (Array.isArray(n.todos) ? n.todos : []).map((t) => ({ id: t.id || uid(), t: String(t.t || ''), done: !!t.done })),
    due: Number(n.due) || 0,        // reminder time in ms, 0 = none
    mini: !!n.mini,                 // folded down to its header
    z: Number(n.z) || 0
  }));
}

const noteDone = (n) => n.mode === 'list' && n.todos.length > 0 && n.todos.every((t) => t.done);
const noteLate = (n) => n.due > 0 && n.due <= Date.now() && !noteDone(n);
const hasContent = (n) => (n.mode === 'list' ? n.todos.some((t) => t.t.trim()) : n.text.trim().length > 0);

function saveNotesSoon() { clearTimeout(noteSaveTimer); noteSaveTimer = setTimeout(() => { noteSaveTimer = 0; save(); }, 350); }
function flushNotes() { if (noteSaveTimer) { clearTimeout(noteSaveTimer); noteSaveTimer = 0; save(); } }

const toLocalInput = (ts) => {                    // ms -> value for <input type="datetime-local">
  if (!ts) return '';
  const d = new Date(ts), p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const dueText = (ts) => new Date(ts).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// ---------- render ----------
function renderNotes() {
  const layer = $('notes'), btn = $('notesBtn');
  layer.hidden = !root.showNotes;
  btn.classList.toggle('on', root.showNotes);
  btn.setAttribute('aria-pressed', String(root.showNotes));
  btn.title = root.showNotes ? 'Hide sticky notes' : 'Show sticky notes';
  layer.innerHTML = '';
  noteZ = Math.max(10, ...state.notes.map((n) => n.z));
  if (root.showNotes) state.notes.forEach((n) => layer.appendChild(noteEl(n)));
  updateNotesBadge();
}

function updateNotesBadge() {
  const c = state.notes.filter(noteLate).length, b = $('notesBadge');
  b.textContent = c > 9 ? '9+' : String(c); b.hidden = !c;
}

// where the note is shown: kept inside the window without changing the saved position
function placeNote(el, n) {
  el.style.left = clampN(n.x, 90 - n.w, Math.max(0, innerWidth - 90)) + 'px';
  el.style.top = clampN(n.y, 0, Math.max(0, innerHeight - 44)) + 'px';
  el.style.width = n.w + 'px';
  el.style.height = n.mini ? 'auto' : n.h + 'px';
}

function noteEl(n) {
  const el = document.createElement('article');
  el.className = 'note' + (n.mini ? ' mini' : '');
  el.dataset.id = n.id;
  el.style.setProperty('--nc', n.color);
  el.style.setProperty('--tilt', ((noteHash(n.id) % 5) - 2) * 0.45 + 'deg');
  el.style.zIndex = n.z;
  placeNote(el, n);
  el.innerHTML = `
    <div class="note-head" title="Drag to move. Double-click to fold.">
      <span class="note-grip">${IC.grip}</span>
      <span class="note-tools">
        <button class="nb" data-a="bell"></button>
        <button class="nb" data-a="mode"></button>
        <button class="nb" data-a="color" title="Change color">${NIC.drop}</button>
        <button class="nb" data-a="del" title="Delete note">${NIC.close}</button>
      </span>
    </div>
    <div class="note-body"></div>
    <div class="note-foot"></div>
    <i class="note-resize" title="Drag to resize"></i>`;
  const q = (s) => el.querySelector(s);
  const head = q('.note-head');

  el.addEventListener('pointerdown', () => {                       // clicking a note brings it to the front
    if (n.z !== noteZ) { n.z = ++noteZ; el.style.zIndex = n.z; saveNotesSoon(); }
  });
  head.addEventListener('pointerdown', (e) => dragNote(e, el, n));
  head.addEventListener('dblclick', (e) => {
    if (e.target.closest('button')) return;
    n.mini = !n.mini; el.classList.toggle('mini', n.mini); placeNote(el, n); save();
  });
  q('.note-resize').addEventListener('pointerdown', (e) => resizeNote(e, el, n));

  q('[data-a=color]').onclick = () => {
    n.color = NOTE_COLORS[(NOTE_COLORS.indexOf(n.color) + 1) % NOTE_COLORS.length];
    el.style.setProperty('--nc', n.color); save();
  };
  q('[data-a=bell]').onclick = () => editReminder(n, el);
  q('[data-a=mode]').onclick = () => { convertNote(n); fillBody(el, n); paintNote(el, n); save(); };
  q('[data-a=del]').onclick = async () => {
    if (hasContent(n) && !(await confirmBox('Delete this note?', 'Its text and checklist will be removed. This cannot be undone.', 'Delete'))) return;
    const i = state.notes.findIndex((x) => x.id === n.id);
    if (i >= 0) state.notes.splice(i, 1);
    save(); el.remove(); updateNotesBadge();
  };

  fillBody(el, n); paintNote(el, n);
  return el;
}

// the header buttons and the footer depend on the note's mode and reminder
function paintNote(el, n) {
  const mode = el.querySelector('[data-a=mode]'), bell = el.querySelector('[data-a=bell]');
  mode.innerHTML = n.mode === 'list' ? NIC.text : NIC.list;
  mode.title = n.mode === 'list' ? 'Switch to plain text' : 'Switch to checklist';
  bell.innerHTML = NIC.bell;
  bell.title = n.due ? 'Change reminder' : 'Add a reminder';
  bell.classList.toggle('set', !!n.due);

  const foot = el.querySelector('.note-foot'); foot.innerHTML = '';
  if (n.mode === 'list' && n.todos.length) {
    const p = document.createElement('span'); p.className = 'prog';
    p.textContent = `${n.todos.filter((t) => t.done).length} / ${n.todos.length} done`;
    foot.appendChild(p);
  }
  if (n.due) {
    const chip = document.createElement('button'); chip.className = 'chip';
    const late = noteLate(n), done = noteDone(n);
    chip.classList.toggle('overdue', late); chip.classList.toggle('done', done);
    chip.innerHTML = NIC.bell;
    chip.append((late ? 'Overdue · ' : '') + dueText(n.due));
    chip.title = 'Change reminder';
    chip.onclick = () => editReminder(n, el);
    const x = document.createElement('button'); x.className = 'chip-x'; x.title = 'Remove reminder'; x.innerHTML = NIC.close;
    x.onclick = () => { n.due = 0; save(); paintNote(el, n); updateNotesBadge(); };
    foot.append(chip, x);
  }
  el.classList.toggle('late', noteLate(n));
}

function fillBody(el, n) {
  const body = el.querySelector('.note-body'); body.innerHTML = '';
  if (n.mode === 'text') {
    const ta = document.createElement('textarea');
    ta.value = n.text; ta.placeholder = 'Write a note…'; ta.spellcheck = false;
    ta.oninput = () => { n.text = ta.value; saveNotesSoon(); };
    ta.onkeydown = (e) => { if (e.key === 'Escape') ta.blur(); };
    body.appendChild(ta);
    return;
  }
  if (!n.todos.length) n.todos.push({ id: uid(), t: '', done: false });
  const box = document.createElement('div'); box.className = 'todos';
  n.todos.forEach((t) => box.appendChild(todoRow(el, n, t)));
  const add = document.createElement('button'); add.className = 'todo-add'; add.textContent = '+ Add item';
  add.onclick = () => addTodo(el, n, n.todos.length);
  body.append(box, add);
}

function todoRow(el, n, t) {
  const row = document.createElement('div'); row.className = 'todo' + (t.done ? ' done' : '');
  const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = t.done;
  const tx = document.createElement('input'); tx.type = 'text'; tx.className = 'todo-t'; tx.value = t.t; tx.placeholder = 'To-do'; tx.spellcheck = false; tx.autocomplete = 'off';
  const x = document.createElement('button'); x.className = 'todo-x'; x.title = 'Remove item'; x.innerHTML = NIC.close;
  cb.onchange = () => { t.done = cb.checked; row.classList.toggle('done', t.done); saveNotesSoon(); paintNote(el, n); updateNotesBadge(); };
  tx.oninput = () => { t.t = tx.value; saveNotesSoon(); };
  tx.onkeydown = (e) => {
    const i = n.todos.indexOf(t);
    if (e.key === 'Enter') { e.preventDefault(); addTodo(el, n, i + 1); }
    else if (e.key === 'Backspace' && !tx.value && n.todos.length > 1) { e.preventDefault(); removeTodo(el, n, i); }
    else if (e.key === 'Escape') tx.blur();
  };
  x.onclick = () => removeTodo(el, n, n.todos.indexOf(t));
  row.append(cb, tx, x);
  return row;
}
function focusTodo(el, i) { el.querySelectorAll('.todo-t')[i]?.focus(); }
function addTodo(el, n, at) {
  n.todos.splice(at, 0, { id: uid(), t: '', done: false });
  fillBody(el, n); paintNote(el, n); saveNotesSoon(); focusTodo(el, at);
}
function removeTodo(el, n, i) {
  n.todos.splice(i, 1);
  fillBody(el, n); paintNote(el, n); saveNotesSoon(); focusTodo(el, Math.max(0, i - 1));
}

// text <-> checklist: one line per item
function convertNote(n) {
  if (n.mode === 'text') {
    n.todos = n.text.split('\n').map((l) => l.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean).map((t) => ({ id: uid(), t, done: false }));
    n.mode = 'list';
  } else {
    n.text = n.todos.map((t) => t.t).filter((s) => s.trim()).join('\n');
    n.mode = 'text';
  }
}

async function editReminder(n, el) {
  const r = await ask('Reminder', [
    { name: 'due', label: 'Remind me at', type: 'datetime-local', value: toLocalInput(n.due) }
  ], { ok: 'Set reminder', message: 'You get a desktop notification at that time while Chrome is running. Leave it empty to remove the reminder.' });
  if (!r) return;
  const ts = r.due ? new Date(r.due).getTime() : 0;
  n.due = Number.isFinite(ts) ? ts : 0;
  save(); paintNote(el, n); updateNotesBadge();
  if (n.due && n.due <= Date.now()) toast('That time has already passed, so the note shows as overdue.');
  else if (n.due) toast('Reminder set for ' + dueText(n.due));
}

// ---------- drag and resize (pointer events, so it works with the mouse, a pen or touch) ----------
function dragNote(e, el, n) {
  if (e.button !== 0 || e.target.closest('button')) return;
  e.preventDefault();
  const head = e.currentTarget;
  head.setPointerCapture(e.pointerId);
  const sx = e.clientX, sy = e.clientY, ox = parseFloat(el.style.left), oy = parseFloat(el.style.top);
  el.classList.add('moving');
  const move = (ev) => {
    el.style.left = clampN(ox + ev.clientX - sx, 90 - el.offsetWidth, innerWidth - 90) + 'px';
    el.style.top = clampN(oy + ev.clientY - sy, 0, innerHeight - 44) + 'px';
  };
  const up = () => {
    head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up);
    el.classList.remove('moving');
    n.x = parseFloat(el.style.left); n.y = parseFloat(el.style.top); save();
  };
  head.addEventListener('pointermove', move); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
}

function resizeNote(e, el, n) {
  if (e.button !== 0 || n.mini) return;
  e.preventDefault(); e.stopPropagation();
  const grip = e.currentTarget;
  grip.setPointerCapture(e.pointerId);
  const sx = e.clientX, sy = e.clientY, w0 = n.w, h0 = n.h;
  el.classList.add('moving');
  const move = (ev) => {
    n.w = clampN(w0 + ev.clientX - sx, NOTE_MIN.w, NOTE_MAX.w);
    n.h = clampN(h0 + ev.clientY - sy, NOTE_MIN.h, NOTE_MAX.h);
    el.style.width = n.w + 'px'; el.style.height = n.h + 'px';
  };
  const up = () => {
    grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
    el.classList.remove('moving'); save();
  };
  grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
}

// ---------- add, show / hide ----------
function addNote() {
  root.showNotes = true;
  const k = state.notes.length % 6;
  const n = fixNotes([{
    id: uid(), x: innerWidth - 270 - k * 30, y: 170 + k * 30,
    color: NOTE_COLORS[state.notes.length % NOTE_COLORS.length], z: ++noteZ
  }])[0];
  state.notes.push(n);
  save(); renderNotes();
  $('notes').querySelector(`[data-id="${n.id}"] textarea`)?.focus();
}

function setNotesShown(show) {
  root.showNotes = show; save(); renderNotes();
}

function setupNotes() {
  $('notesBtn').onclick = () => setNotesShown(!root.showNotes);
  $('addNote').onclick = addNote;
  addEventListener('resize', () => { document.querySelectorAll('.note').forEach((el) => { const n = state.notes.find((x) => x.id === el.dataset.id); if (n) placeNote(el, n); }); });
  addEventListener('pagehide', flushNotes);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushNotes(); });

  // overdue marks and the badge follow the clock
  setInterval(() => {
    document.querySelectorAll('.note').forEach((el) => { const n = state.notes.find((x) => x.id === el.dataset.id); if (n) paintNote(el, n); });
    updateNotesBadge();
  }, 30000);

  // "Snooze" on a notification changes a note's time from background.js: pick that up without redrawing
  if (hasChrome && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((ch, area) => {
      const inc = area === 'local' && ch.worldTab && ch.worldTab.newValue;
      if (!inc || !Array.isArray(inc.spaces)) return;
      const mine = new Map(root.spaces.flatMap((s) => s.notes.map((n) => [n.id, n])));
      let changed = false;
      inc.spaces.forEach((s) => (s.notes || []).forEach((n) => {
        const m = mine.get(n.id);
        if (m && (Number(n.due) || 0) !== m.due) { m.due = Number(n.due) || 0; changed = true; }
      }));
      if (!changed) return;
      document.querySelectorAll('.note').forEach((el) => { const n = state.notes.find((x) => x.id === el.dataset.id); if (n) paintNote(el, n); });
      updateNotesBadge();
    });
  }
}
