// CampusConnect frontend. Talks to the same-origin API (/api/...). The login token lives in an
// httpOnly cookie that JavaScript cannot read, so this file never touches the token.
const API = '/api';
const COLORS = ['c-lime', 'c-pink', 'c-yellow', 'c-purple'];
const EMOJI = { tech: '💻', learning: '🎯', fun: '🎉' };
const LABEL = { tech: 'Tech', learning: 'Learning', fun: 'Fun' };

const $ = (id) => document.getElementById(id);
let user = null;
let events = [];
let filter = 'all';
let editingId = null;
let authMode = 'login';

// ---------- helpers ----------
function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text; // textContent: user input can never inject HTML
  return n;
}
function showToast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(showToast.t);
  showToast.t = setTimeout(() => t.classList.remove('show'), 2800);
}
function prettyDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
async function api(path, options = {}) {
  let res;
  try {
    res = await fetch(API + path, { headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...options });
  } catch (e) {
    throw { status: 0, message: "Can't reach the server. Open the site from the server address (http://localhost:5000).", details: [] };
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw { status: res.status, message: data.error || 'Request failed', details: data.details || [] };
  return data;
}
function setErrors(ul, list) { ul.replaceChildren(...list.map((m) => el('li', '', m))); }

// ---------- auth UI ----------
function applyAuthUI() {
  document.querySelectorAll('[data-show]').forEach((node) => {
    const mode = node.dataset.show;
    node.hidden = mode === 'guest' ? !!user : mode === 'user' ? !user : mode === 'admin' ? !(user && user.role === 'admin') : false;
  });
  if (user) $('userName').textContent = user.name;
}

async function fetchMe() {
  try { return (await api('/auth/me')).user; } catch (e) { return null; }
}

function openAuth(mode) {
  setAuthMode(mode);
  setErrors($('authErrors'), []);
  $('authForm').reset();
  if (!$('authDialog').open) $('authDialog').showModal();
  document.getElementById(mode === 'register' ? 'authName' : 'authEmail').focus();
}
function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
  const reg = mode === 'register';
  $('nameField').hidden = !reg;
  $('pwHint').hidden = !reg;
  $('authTitle').textContent = reg ? 'Join CampusConnect' : 'Welcome back';
  $('authSubmit').textContent = reg ? 'Create account' : 'Log in';
  $('authPassword').autocomplete = reg ? 'new-password' : 'current-password';
}

document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setAuthMode(t.dataset.mode)));
$('loginBtn').addEventListener('click', () => openAuth('login'));
$('signupBtn').addEventListener('click', () => openAuth('register'));
$('heroSignup').addEventListener('click', () => openAuth('register'));
$('authClose').addEventListener('click', () => $('authDialog').close());

$('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = { email: $('authEmail').value.trim(), password: $('authPassword').value };
  if (authMode === 'register') body.name = $('authName').value.trim();
  $('authSubmit').disabled = true;
  try {
    const data = await api('/auth/' + authMode, { method: 'POST', body: JSON.stringify(body) });
    user = data.user;
    $('authDialog').close();
    showToast(authMode === 'register' ? '🎉 Welcome, ' + user.name + '!' : '👋 Welcome back, ' + user.name);
    await refreshAll();
  } catch (err) {
    setErrors($('authErrors'), err.details && err.details.length ? err.details : [err.message]);
  } finally {
    $('authSubmit').disabled = false;
  }
});

$('logoutBtn').addEventListener('click', async () => {
  try { await api('/auth/logout', { method: 'POST' }); } catch (e) { /* ignore */ }
  user = null;
  resetForm();
  showToast('Logged out');
  await refreshAll();
});

// ---------- mobile menu ----------
$('menuBtn').addEventListener('click', () => {
  const open = $('nav').classList.toggle('open');
  $('menuBtn').setAttribute('aria-expanded', open);
});
$('nav').querySelectorAll('a').forEach((a) => a.addEventListener('click', () => {
  $('nav').classList.remove('open');
  $('menuBtn').setAttribute('aria-expanded', 'false');
}));

// ---------- events ----------
async function loadEvents() {
  const status = $('status');
  status.className = 'status';
  try {
    events = await api('/events');
    renderEvents();
  } catch (e) {
    $('eventGrid').replaceChildren();
    status.className = 'status error';
    status.textContent = e.message;
  }
}

function eventCard(ev, i, mode) {
  const card = el('article', 'card ' + COLORS[i % COLORS.length]);
  card.append(
    el('div', 'card-emoji', EMOJI[ev.category] || '✦'),
    el('span', 'tag', LABEL[ev.category] || ev.category),
    el('h3', '', ev.title),
    el('p', '', ev.description),
    el('p', 'meta', '📅 ' + prettyDate(ev.date) + ' · 📍 ' + ev.venue)
  );
  if (ev.registrationCount !== undefined && mode === 'feed') {
    card.append(el('p', 'count', '👥 ' + ev.registrationCount + ' registered'));
  }
  const actions = el('div', 'card-actions');
  const isAdmin = user && user.role === 'admin';

  if (mode === 'mine') {
    const cancel = el('button', 'btn btn-black btn-sm', 'Cancel registration');
    cancel.addEventListener('click', () => unregister(ev));
    actions.append(cancel);
  } else if (isAdmin) {
    const edit = el('button', 'btn btn-edit btn-sm', 'Edit');
    const del = el('button', 'btn btn-del btn-sm', 'Delete');
    const att = el('button', 'btn btn-white btn-sm', 'Attendees');
    edit.addEventListener('click', () => startEdit(ev));
    del.addEventListener('click', () => removeEvent(ev));
    att.addEventListener('click', () => showAttendees(ev));
    actions.append(edit, att, del);
  } else if (!user) {
    const b = el('button', 'btn btn-black btn-sm', 'Log in to register');
    b.addEventListener('click', () => openAuth('login'));
    actions.append(b);
  } else if (ev.registered) {
    const ok = el('button', 'btn btn-ok btn-sm', '✓ Registered');
    ok.disabled = true;
    const cancel = el('button', 'btn btn-black btn-sm', 'Cancel');
    cancel.addEventListener('click', () => unregister(ev));
    actions.append(ok, cancel);
  } else {
    const reg = el('button', 'btn btn-black btn-sm', 'Register');
    reg.addEventListener('click', () => register(ev));
    actions.append(reg);
  }
  card.append(actions);
  return card;
}

function renderEvents() {
  const shown = events.filter((e) => filter === 'all' || e.category === filter);
  $('eventGrid').replaceChildren(...shown.map((ev, i) => eventCard(ev, i, 'feed')));
  $('status').className = 'status';
  $('status').textContent = shown.length ? '' : 'No events here yet.';
}

document.querySelectorAll('.chip').forEach((chip) => chip.addEventListener('click', () => {
  document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
  chip.classList.add('active');
  filter = chip.dataset.filter;
  renderEvents();
}));

// ---------- my registrations (scoped to the signed-in user by the server) ----------
async function loadMine() {
  if (!user) return;
  try {
    const mine = await api('/me/registrations');
    $('mineGrid').replaceChildren(...mine.map((ev, i) => eventCard(ev, i, 'mine')));
    $('mineStatus').textContent = mine.length ? '' : "You haven't registered for anything yet. Pick an event above!";
  } catch (e) {
    $('mineStatus').textContent = e.message;
  }
}

async function register(ev) {
  try {
    await api('/events/' + ev.id + '/register', { method: 'POST' });
    showToast('✅ Registered for ' + ev.title);
    await refreshAll();
  } catch (e) { handleActionError(e); }
}
async function unregister(ev) {
  try {
    await api('/events/' + ev.id + '/register', { method: 'DELETE' });
    showToast('Registration cancelled');
    await refreshAll();
  } catch (e) { handleActionError(e); }
}
function handleActionError(e) {
  if (e.status === 401) { user = null; applyAuthUI(); openAuth('login'); showToast('Please log in again'); }
  else showToast('⚠️ ' + e.message);
}

// ---------- admin: create / update / delete / attendees ----------
const form = $('eventForm');

function readForm() {
  const f = new FormData(form);
  return { title: f.get('title').trim(), category: f.get('category'), date: f.get('date'),
    venue: f.get('venue').trim(), description: f.get('description').trim() };
}
function clientCheck(d) {
  const errs = [];
  if (d.title.length < 3) errs.push('Title must be at least 3 characters');
  if (!d.date) errs.push('Please pick a date');
  if (d.venue.length < 2) errs.push('Venue must be at least 2 characters');
  if (d.description.length < 10) errs.push('Description must be at least 10 characters');
  return errs;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = readForm();
  const local = clientCheck(data);
  if (local.length) return setErrors($('formErrors'), local);
  setErrors($('formErrors'), []);
  $('submitBtn').disabled = true;
  try {
    if (editingId) {
      await api('/events/' + editingId, { method: 'PUT', body: JSON.stringify(data) });
      showToast('✅ Event updated');
    } else {
      await api('/events', { method: 'POST', body: JSON.stringify(data) });
      showToast('🎉 Event added');
    }
    resetForm();
    await refreshAll();
    $('events').scrollIntoView({ behavior: 'smooth' });
  } catch (err) {
    if (err.status === 401 || err.status === 403) return handleActionError(err);
    setErrors($('formErrors'), err.details && err.details.length ? err.details : [err.message]);
  } finally {
    $('submitBtn').disabled = false;
  }
});

function startEdit(ev) {
  editingId = ev.id;
  form.elements.title.value = ev.title;
  form.elements.category.value = ev.category;
  form.elements.date.value = ev.date;
  form.elements.venue.value = ev.venue;
  form.elements.description.value = ev.description;
  $('formTitle').textContent = 'Edit Event';
  $('submitBtn').textContent = 'Save Changes ✦';
  $('cancelBtn').hidden = false;
  setErrors($('formErrors'), []);
  $('manage').scrollIntoView({ behavior: 'smooth' });
}
function resetForm() {
  editingId = null;
  form.reset();
  $('formTitle').textContent = 'Add an Event';
  $('submitBtn').textContent = 'Add Event ✦';
  $('cancelBtn').hidden = true;
  setErrors($('formErrors'), []);
}
$('cancelBtn').addEventListener('click', resetForm);

async function removeEvent(ev) {
  if (!confirm('Delete "' + ev.title + '"? Its registrations will be removed too.')) return;
  try {
    await api('/events/' + ev.id, { method: 'DELETE' });
    showToast('🗑️ Event deleted');
    if (editingId === ev.id) resetForm();
    await refreshAll();
  } catch (e) { handleActionError(e); }
}

async function showAttendees(ev) {
  $('attTitle').textContent = 'Attendees: ' + ev.title;
  $('attList').replaceChildren(el('li', '', 'Loading…'));
  $('attDialog').showModal();
  try {
    const list = await api('/events/' + ev.id + '/attendees');
    if (!list.length) return $('attList').replaceChildren(el('li', '', 'Nobody has registered yet.'));
    $('attList').replaceChildren(...list.map((a) => {
      const li = el('li', '', a.name);
      li.append(el('small', '', a.email));
      return li;
    }));
  } catch (e) {
    $('attList').replaceChildren(el('li', '', e.message));
  }
}
$('attClose').addEventListener('click', () => $('attDialog').close());

// ---------- boot ----------
async function refreshAll() {
  applyAuthUI();
  await loadEvents();
  await loadMine();
}

(async function init() {
  user = await fetchMe();
  await refreshAll();
})();
