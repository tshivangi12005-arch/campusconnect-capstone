// Run with: npm test   (temporary JSON store; never touches real data)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const createApp = require('../src/app');
const createJsonStore = require('../src/store/jsonStore');

const good = { title: 'Robotics Expo', category: 'tech', date: '2027-03-05', venue: 'Block C Lab', description: 'Show off robots built by students.' };

function client(base) {
  let cookie = '';
  return {
    setCookie(c) { cookie = c; },
    async req(method, url, body) {
      const r = await fetch(base + url, {
        method,
        headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
        body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
      });
      const t = r.headers.getSetCookie().find((c) => c.startsWith('cc_token='));
      if (t) { const v = t.split(';')[0]; cookie = v === 'cc_token=' ? '' : v; }
      let data = null; try { data = await r.json(); } catch (e) { /* no body */ }
      return { status: r.status, data, setCookie: t, headers: r.headers };
    },
  };
}

test('CampusConnect capstone: auth, roles and user-scoped data', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-'));
  const store = createJsonStore(dir);
  await store.init();
  await store.users.create({ name: 'Admin', email: 'admin@test.dev', passwordHash: await bcrypt.hash('Admin@12345', 4), role: 'admin' });
  const server = createApp(store, { jwtSecret: 'test-secret', bcryptRounds: 4, authLimitMax: 1000 }).listen(0);
  const base = 'http://127.0.0.1:' + server.address().port;

  const anon = client(base), alice = client(base), bob = client(base), admin = client(base);
  let eventId;

  await t.test('register: 201, cookie is httpOnly, no password hash in response', async () => {
    const r = await alice.req('POST', '/api/auth/register', { name: 'Alice', email: 'Alice@Test.dev', password: 'Passw0rdA' });
    assert.strictEqual(r.status, 201);
    assert.match(r.setCookie, /HttpOnly/i);
    assert.match(r.setCookie, /SameSite=Lax/i);
    assert.strictEqual(r.data.user.email, 'alice@test.dev');
    assert.strictEqual(r.data.user.role, 'student');
    assert.ok(!JSON.stringify(r.data).includes('passwordHash'));
  });
  await t.test('password is stored hashed (bcrypt), never as plain text', async () => {
    const u = await store.users.findOne({ email: 'alice@test.dev' });
    assert.notStrictEqual(u.passwordHash, 'Passw0rdA');
    assert.match(u.passwordHash, /^\$2[aby]\$/);
    assert.ok(await bcrypt.compare('Passw0rdA', u.passwordHash));
  });
  await t.test('cannot self-assign admin role at signup', async () => {
    const r = await bob.req('POST', '/api/auth/register', { name: 'Bob', email: 'bob@test.dev', password: 'Passw0rdB', role: 'admin' });
    assert.strictEqual(r.status, 201);
    assert.strictEqual(r.data.user.role, 'student');
  });
  await t.test('duplicate email -> 409, weak password -> 400', async () => {
    assert.strictEqual((await anon.req('POST', '/api/auth/register', { name: 'Al', email: 'alice@test.dev', password: 'Passw0rdA' })).status, 409);
    assert.strictEqual((await anon.req('POST', '/api/auth/register', { name: 'Zed', email: 'z@test.dev', password: 'short' })).status, 400);
    assert.strictEqual((await anon.req('POST', '/api/auth/register', { name: 'Zed', email: 'z@test.dev', password: 'onlyletters' })).status, 400);
  });
  await t.test('login: wrong password and unknown email give the same 401', async () => {
    const a = await anon.req('POST', '/api/auth/login', { email: 'alice@test.dev', password: 'wrong-pass1' });
    const b = await anon.req('POST', '/api/auth/login', { email: 'nobody@test.dev', password: 'whatever123' });
    assert.strictEqual(a.status, 401); assert.strictEqual(b.status, 401);
    assert.deepStrictEqual(a.data, b.data);
  });
  await t.test('login ok + /me works, /me without login is 401', async () => {
    assert.strictEqual((await admin.req('POST', '/api/auth/login', { email: 'admin@test.dev', password: 'Admin@12345' })).status, 200);
    assert.strictEqual((await admin.req('GET', '/api/auth/me')).data.user.role, 'admin');
    assert.strictEqual((await anon.req('GET', '/api/auth/me')).status, 401);
  });
  await t.test('a tampered token is rejected', async () => {
    const fake = client(base);
    fake.setCookie('cc_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalidsignature');
    assert.strictEqual((await fake.req('GET', '/api/auth/me')).status, 401);
  });
  await t.test('events: anyone can read; only admin can create/update/delete', async () => {
    assert.strictEqual((await anon.req('GET', '/api/events')).status, 200);
    assert.strictEqual((await anon.req('POST', '/api/events', good)).status, 401);
    assert.strictEqual((await alice.req('POST', '/api/events', good)).status, 403);
    const r = await admin.req('POST', '/api/events', good);
    assert.strictEqual(r.status, 201); eventId = r.data.id;
    assert.strictEqual((await alice.req('PUT', '/api/events/' + eventId, good)).status, 403);
    assert.strictEqual((await alice.req('DELETE', '/api/events/' + eventId)).status, 403);
    assert.strictEqual((await admin.req('POST', '/api/events', { title: 'x' })).status, 400);
    assert.strictEqual((await admin.req('GET', '/api/events/nope')).status, 404);
  });
  await t.test('register for event: needs login, 201, duplicate 409, unknown event 404', async () => {
    assert.strictEqual((await anon.req('POST', `/api/events/${eventId}/register`)).status, 401);
    assert.strictEqual((await alice.req('POST', `/api/events/${eventId}/register`)).status, 201);
    assert.strictEqual((await alice.req('POST', `/api/events/${eventId}/register`)).status, 409);
    assert.strictEqual((await alice.req('POST', '/api/events/nope/register')).status, 404);
  });
  await t.test('DATA SCOPING: each user only sees their own registrations', async () => {
    const a = await alice.req('GET', '/api/me/registrations');
    const b = await bob.req('GET', '/api/me/registrations');
    assert.strictEqual(a.data.length, 1);
    assert.strictEqual(a.data[0].id, eventId);
    assert.strictEqual(b.data.length, 0);
    assert.strictEqual((await anon.req('GET', '/api/me/registrations')).status, 401);
  });
  await t.test('DATA SCOPING: bob cannot cancel alice\'s registration', async () => {
    assert.strictEqual((await bob.req('DELETE', `/api/events/${eventId}/register`)).status, 404);
    assert.strictEqual((await alice.req('GET', '/api/me/registrations')).data.length, 1);
  });
  await t.test('event list shows own "registered" flag and public counts', async () => {
    const a = (await alice.req('GET', '/api/events')).data.find((e) => e.id === eventId);
    const b = (await bob.req('GET', '/api/events')).data.find((e) => e.id === eventId);
    assert.strictEqual(a.registered, true); assert.strictEqual(b.registered, false);
    assert.strictEqual(a.registrationCount, 1); assert.strictEqual(b.registrationCount, 1);
  });
  await t.test('attendee list is admin only', async () => {
    assert.strictEqual((await alice.req('GET', `/api/events/${eventId}/attendees`)).status, 403);
    const r = await admin.req('GET', `/api/events/${eventId}/attendees`);
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.data.map((x) => x.email), ['alice@test.dev']);
  });
  await t.test('alice can cancel her own registration', async () => {
    assert.strictEqual((await alice.req('DELETE', `/api/events/${eventId}/register`)).status, 200);
    assert.strictEqual((await alice.req('GET', '/api/me/registrations')).data.length, 0);
    await alice.req('POST', `/api/events/${eventId}/register`);
  });
  await t.test('deleting an event removes its registrations', async () => {
    assert.strictEqual((await admin.req('DELETE', '/api/events/' + eventId)).status, 200);
    assert.strictEqual((await store.registrations.list({ eventId })).length, 0);
    assert.strictEqual((await alice.req('GET', '/api/me/registrations')).data.length, 0);
    assert.strictEqual((await admin.req('DELETE', '/api/events/' + eventId)).status, 404);
  });
  await t.test('logout clears the session', async () => {
    assert.strictEqual((await alice.req('POST', '/api/auth/logout')).status, 200);
    assert.strictEqual((await alice.req('GET', '/api/auth/me')).status, 401);
  });
  await t.test('security headers present, broken JSON -> 400', async () => {
    const r = await anon.req('GET', '/api/health');
    assert.ok(r.headers.get('content-security-policy'));
    assert.strictEqual(r.headers.get('x-powered-by'), null);
    assert.strictEqual((await anon.req('POST', '/api/auth/login', '{bad')).status, 400);
  });
  server.close();
});

test('login endpoint is rate limited', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-'));
  const store = createJsonStore(dir); await store.init();
  const server = createApp(store, { jwtSecret: 's', bcryptRounds: 4, authLimitMax: 3 }).listen(0);
  const c = client('http://127.0.0.1:' + server.address().port);
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await c.req('POST', '/api/auth/login', { email: 'a@b.co', password: 'nopenope1' })).status);
  assert.deepStrictEqual(codes, [401, 401, 401, 429, 429]);
  server.close();
});
