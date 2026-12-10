// HTTP tests for the /api routes. The app runs on an ephemeral port against
// the in-memory store, so no database and no network are needed.
delete process.env.MONGODB_URI; // never reach for a real cluster from a test
process.env.NODE_ENV = 'test'; // session cookie is HTTPS-only in production

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { ObjectId } = require('mongodb');
const app = require('../server');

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
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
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

test('demo login signs in as the demo user', async () => {
  const request = client();

  assert.equal((await request('POST', '/api/auth/demo')).status, 200);
  assert.equal((await request('GET', '/api/me')).body.username, 'demo');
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
  assert.equal((await client()('GET', `/api/listings/${id}`)).body.title, 'Road bike');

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
  assert.equal((await client()('GET', `/api/listings/${id}`)).status, 200);

  await seller.request('DELETE', `/api/listings/${id}`);
  assert.equal((await client()('GET', `/api/listings/${id}`)).status, 404);
});

// --- Profile and favorites ---

test('profile lists the user\'s own listings and favorites', async () => {
  const seller = await signedInUser();
  const buyer = await signedInUser();
  const id = await createListing(seller.request);

  // Favoriting twice must not list the item twice.
  assert.equal((await buyer.request('POST', `/api/favorites/${id}`)).status, 204);
  assert.equal((await buyer.request('POST', `/api/favorites/${id}`)).status, 204);

  const buyerProfile = (await buyer.request('GET', '/api/profile')).body;
  assert.deepEqual(buyerProfile.favorites.map(l => l._id), [id]);
  assert.deepEqual(buyerProfile.listings, []);
  assert.deepEqual(buyerProfile.favorites[0].favoriteUsers, [buyer.username]);

  const sellerProfile = (await seller.request('GET', '/api/profile')).body;
  assert.deepEqual(sellerProfile.listings.map(l => l._id), [id]);
  assert.deepEqual(sellerProfile.favorites, []);
});

test('removing a favorite takes it off the profile and the listing', async () => {
  const seller = await signedInUser();
  const buyer = await signedInUser();
  const id = await createListing(seller.request);
  await buyer.request('POST', `/api/favorites/${id}`);

  assert.equal((await buyer.request('DELETE', `/api/favorites/${id}`)).status, 204);

  assert.deepEqual((await buyer.request('GET', '/api/profile')).body.favorites, []);
  assert.deepEqual((await client()('GET', `/api/listings/${id}`)).body.favoriteUsers, []);
});
