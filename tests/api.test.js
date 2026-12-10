// HTTP tests for the /api routes. The app runs on an ephemeral port against
// the in-memory store, so no database and no network are needed.
delete process.env.MONGODB_URI; // never reach for a real cluster from a test
process.env.NODE_ENV = 'test'; // session cookie is HTTPS-only in production

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ObjectId } = require('mongodb');
const app = require('../server');
const { UPLOADS_DIR } = require('../lib/sandbox');

let server;
let base;

before(async () => {
  server = app.listen(0);
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  server.closeAllConnections();
});

// A small client that keeps the session cookie between calls, like a browser.
function client() {
  let cookie = '';
  return async function request(method, path, body) {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
    const res = await fetch(base + path, {
      method,
      headers,
      body: body === undefined || isForm ? body : JSON.stringify(body),
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await res.text();
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    return { status: res.status, body: isJson ? JSON.parse(text) : text };
  };
}

let userCount = 0;

// Sign up a new user and log in. Returns the logged-in client and the username.
async function signedInUser() {
  const username = `user${++userCount}`;
  const request = client();
  const credentials = { username, password: 'correct horse' };
  await request('POST', '/api/auth/signup', { ...credentials, email: `${username}@example.com` });
  const login = await request('POST', '/api/auth/login', credentials);
  assert.equal(login.status, 200);
  return { request, username };
}

async function createListing(request, fields = {}) {
  const res = await request('POST', '/api/listings', { title: 'Road bike', price: '250', ...fields });
  assert.equal(res.status, 201);
  return res.body._id;
}

// --- Listings: public reads ---

test('GET /api/listings includes the seeded demo listings', async () => {
  const { status, body } = await client()('GET', '/api/listings');

  assert.equal(status, 200);
  assert.equal(body.filter(l => l.username === 'demo').length, 3);
});

test('search matches titles case-insensitively', async () => {
  const { body } = await client()('GET', '/api/listings/search?q=macbook');

  assert.equal(body.length, 1);
  assert.match(body[0].title, /MacBook/);
});

test('search treats regex characters in the query as plain text', async () => {
  const request = client();

  // Unescaped, ".*" would match every title.
  const wildcard = await request('GET', '/api/listings/search?q=' + encodeURIComponent('.*'));
  assert.deepEqual(wildcard.body, []);

  const literal = await request('GET', '/api/listings/search?q=' + encodeURIComponent('(Set of 2)'));
  assert.equal(literal.body.length, 1);
});

test('GET /api/listings/:id returns 404 for an unknown id and 400 for a malformed one', async () => {
  const request = client();

  assert.equal((await request('GET', `/api/listings/${new ObjectId()}`)).status, 404);
  assert.equal((await request('GET', '/api/listings/not-an-id')).status, 400);
});

// --- Auth ---

test('signup requires a username and a password, and rejects a taken username', async () => {
  const request = client();
  const body = { username: 'taken', password: 'pw' };

  assert.equal((await request('POST', '/api/auth/signup', { username: 'nopass' })).status, 400);
  assert.equal((await request('POST', '/api/auth/signup', { password: 'nouser' })).status, 400);
  assert.equal((await request('POST', '/api/auth/signup', body)).status, 201);
  assert.equal((await request('POST', '/api/auth/signup', body)).status, 409);
});

test('login rejects a wrong password and an unknown user', async () => {
  const { username } = await signedInUser();
  const request = client();

  const wrong = await request('POST', '/api/auth/login', { username, password: 'wrong' });
  assert.equal(wrong.status, 401);

  const unknown = await request('POST', '/api/auth/login', { username: 'nobody', password: 'pw' });
  assert.equal(unknown.status, 401);

  assert.equal((await request('GET', '/api/me')).status, 401);
});

test('login starts a session and never returns the password hash', async () => {
  const username = 'hashcheck';
  const request = client();
  await request('POST', '/api/auth/signup', { username, password: 'pw' });

  const login = await request('POST', '/api/auth/login', { username, password: 'pw' });
  assert.equal(login.status, 200);
  assert.equal(login.body.username, username);
  assert.equal('password' in login.body, false);

  const me = await request('GET', '/api/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.username, username);
  assert.equal('password' in me.body, false);
});

test('logout ends the session', async () => {
  const { request } = await signedInUser();

  assert.equal((await request('POST', '/api/auth/logout')).status, 204);
  assert.equal((await request('GET', '/api/me')).status, 401);
});

test('demo login signs in to a private copy of the demo user', async () => {
  const request = client();

  assert.equal((await request('POST', '/api/auth/demo')).status, 200);
  const me = (await request('GET', '/api/me')).body;
  assert.match(me.username, /^demo-[0-9a-f]{6}$/);

  // The copy owns its own copies of the demo listings.
  const profile = (await request('GET', '/api/profile')).body;
  assert.equal(profile.listings.length, 3);
  assert.ok(profile.listings.every(l => l.username === me.username));
});

test('signing in to the demo account with its password also gives a copy', async () => {
  const request = client();
  const login = await request('POST', '/api/auth/login', { username: 'demo', password: 'demo' });

  assert.equal(login.status, 200);
  assert.match(login.body.username, /^demo-[0-9a-f]{6}$/);
});

test('after a demo sign-in, no listing shows up twice', async () => {
  const request = client();
  await request('POST', '/api/auth/demo');

  const titles = (await request('GET', '/api/listings')).body.map(l => l.title);
  assert.equal(new Set(titles).size, titles.length);

  const anonymous = (await client()('GET', '/api/listings')).body;
  assert.equal(titles.length, anonymous.length);
});

// --- Listings: writes ---

test('creating a listing requires a session, a title and a price', async () => {
  const anonymous = await client()('POST', '/api/listings', { title: 'Road bike', price: 250 });
  assert.equal(anonymous.status, 401);

  const { request } = await signedInUser();
  assert.equal((await request('POST', '/api/listings', { price: 250 })).status, 400);
  assert.equal((await request('POST', '/api/listings', { title: 'Road bike' })).status, 400);
});

test('a new listing stores numbers, defaults and its seller', async () => {
  const { request, username } = await signedInUser();
  const id = await createListing(request, { price: '250' });

  const { body } = await request('GET', `/api/listings/${id}`);
  assert.equal(body.price, 250);
  assert.equal(body.quantity, 1);
  assert.equal(body.category, 'other');
  assert.equal(body.username, username);
  assert.deepEqual(body.images, []);
});

test('only the seller can edit a listing', async () => {
  const seller = await signedInUser();
  const other = await signedInUser();
  const id = await createListing(seller.request);
  const edit = { title: 'Road bike (sold)', price: 200, quantity: 1, description: '', category: 'other' };

  assert.equal((await other.request('PUT', `/api/listings/${id}`, edit)).status, 404);
  assert.equal((await seller.request('GET', `/api/listings/${id}`)).body.title, 'Road bike');

  const updated = await seller.request('PUT', `/api/listings/${id}`, edit);
  assert.equal(updated.status, 200);
  assert.equal(updated.body.title, 'Road bike (sold)');
  assert.equal(updated.body.price, 200);
});

test('only the seller can delete a listing', async () => {
  const seller = await signedInUser();
  const other = await signedInUser();
  const id = await createListing(seller.request);

  await other.request('DELETE', `/api/listings/${id}`);
  assert.equal((await seller.request('GET', `/api/listings/${id}`)).status, 200);

  await seller.request('DELETE', `/api/listings/${id}`);
  assert.equal((await seller.request('GET', `/api/listings/${id}`)).status, 404);
});

// --- Sandboxes: what one visitor writes, nobody else sees ---

test('a visitor\'s listing is invisible to other visitors and to anonymous ones', async () => {
  const a = await signedInUser();
  const b = await signedInUser();
  const id = await createListing(a.request, { title: 'Zebra-striped kayak' });

  for (const request of [b.request, client()]) {
    assert.equal((await request('GET', `/api/listings/${id}`)).status, 404);
    assert.ok(!(await request('GET', '/api/listings')).body.some(l => l._id === id));
    assert.deepEqual((await request('GET', '/api/listings/search?q=zebra')).body, []);
  }
  assert.equal((await a.request('GET', '/api/listings/search?q=zebra')).body.length, 1);
});

test('seed listings cannot be edited or deleted, even from a demo copy', async () => {
  const request = client();
  await request('POST', '/api/auth/demo');
  const seed = (await client()('GET', '/api/listings')).body.find(l => l.username === 'maya_r');
  const edit = { title: 'Changed', price: 1, quantity: 1, description: '', category: 'other' };

  assert.equal((await request('PUT', `/api/listings/${seed._id}`, edit)).status, 404);
  await request('DELETE', `/api/listings/${seed._id}`);
  assert.equal((await client()('GET', `/api/listings/${seed._id}`)).body.title, seed.title);
});

test('editing and deleting a demo copy changes nothing for anyone else', async () => {
  const request = client();
  await request('POST', '/api/auth/demo');
  const [first, second] = (await request('GET', '/api/profile')).body.listings;
  const edit = { title: 'Edited by a visitor', price: 1, quantity: 1, description: '', category: 'other' };

  assert.equal((await request('PUT', `/api/listings/${first._id}`, edit)).status, 200);
  assert.equal((await request('DELETE', `/api/listings/${second._id}`)).status, 204);

  const mine = (await request('GET', '/api/listings')).body.map(l => l.title);
  assert.ok(mine.includes('Edited by a visitor'));
  assert.ok(!mine.includes(second.title));

  const everyone = (await client()('GET', '/api/listings')).body.map(l => l.title);
  assert.ok(!everyone.includes('Edited by a visitor'));
  assert.ok(everyone.includes(first.title));
  assert.ok(everyone.includes(second.title));
});

test('an uploaded photo is served only to the visitor who uploaded it', async () => {
  const a = await signedInUser();
  const b = await signedInUser();
  const form = new FormData();
  form.append('title', 'Lamp with photo');
  form.append('price', '20');
  form.append('images', new Blob(['not really a png'], { type: 'image/png' }), 'lamp.png');

  const created = await a.request('POST', '/api/listings', form);
  assert.equal(created.status, 201);
  const [image] = (await a.request('GET', `/api/listings/${created.body._id}`)).body.images;
  assert.match(image, /^\/uploads\//);

  try {
    assert.equal((await a.request('GET', image)).status, 200);
    assert.equal((await b.request('GET', image)).status, 404);
    assert.equal((await client()('GET', image)).status, 404);
    // Not reachable through the public folder either.
    assert.equal(fs.existsSync(path.join(__dirname, '..', 'public', image)), false);
  } finally {
    fs.rmSync(path.join(UPLOADS_DIR, path.basename(image)), { force: true });
  }
});

// --- Profile and favorites ---

test('profile lists the user\'s own listings and favorites', async () => {
  const user = await signedInUser();
  const id = await createListing(user.request);
  const seed = (await client()('GET', '/api/listings')).body.find(l => l.username === 'maya_r');

  // Favoriting twice must not list the item twice.
  assert.equal((await user.request('POST', `/api/favorites/${id}`)).status, 204);
  assert.equal((await user.request('POST', `/api/favorites/${id}`)).status, 204);
  assert.equal((await user.request('POST', `/api/favorites/${seed._id}`)).status, 204);

  const profile = (await user.request('GET', '/api/profile')).body;
  assert.deepEqual(profile.listings.map(l => l._id), [id]);
  assert.deepEqual(profile.favorites.map(l => l._id).sort(), [id, seed._id].sort());
  assert.deepEqual(profile.favorites.find(l => l._id === id).favoriteUsers, [user.username]);

  // A seed listing's watchers stay as seeded for everyone else.
  const after = (await client()('GET', `/api/listings/${seed._id}`)).body;
  assert.deepEqual(after.favoriteUsers, seed.favoriteUsers);
});

test('another visitor\'s listing cannot be favorited', async () => {
  const seller = await signedInUser();
  const buyer = await signedInUser();
  const id = await createListing(seller.request);

  assert.equal((await buyer.request('POST', `/api/favorites/${id}`)).status, 404);
  assert.deepEqual((await seller.request('GET', `/api/listings/${id}`)).body.favoriteUsers, []);
});

test('removing a favorite takes it off the profile and the listing', async () => {
  const user = await signedInUser();
  const id = await createListing(user.request);
  await user.request('POST', `/api/favorites/${id}`);

  assert.equal((await user.request('DELETE', `/api/favorites/${id}`)).status, 204);

  assert.deepEqual((await user.request('GET', '/api/profile')).body.favorites, []);
  assert.deepEqual((await user.request('GET', `/api/listings/${id}`)).body.favoriteUsers, []);
});
