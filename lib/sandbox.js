// Every visitor works in a private sandbox. Seed rows (no `sandbox` field) are
// what everyone sees and nobody can change; whatever a visitor creates is
// stamped with their sandbox and shown only to them. Sandboxes last a day.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const { DEMO_USERNAME } = require('./seed');
const { seedDemoInbox } = require('./messages');

// Outside public/, so a visitor's photos are served only by the /uploads
// route in server.js, which checks the sandbox.
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const SANDBOX_TTL = 24 * 60 * 60 * 1000;
const SALT_ROUNDS = 10;

// The listings a session may see: the seed, plus its own sandbox. A visitor
// signed into a copy of a seed account sees their copies of its listings
// instead of the originals, so nothing shows up twice.
function visibleListings(session) {
  const seed = { sandbox: null };
  if (!session.sandbox) return seed;
  if (session.clonedFrom) seed.sellerId = { $ne: session.clonedFrom };
  return { $or: [seed, { sandbox: session.sandbox }] };
}

// Delete a listing's uploaded photos from disk. Seed photos sit in public/
// and are shared by every copy of a listing, so only /uploads/ files go.
async function removeListingPhotos(listing) {
  for (const image of listing.images || []) {
    if (typeof image === 'string' && image.startsWith('/uploads/')) {
      await fs.promises.rm(path.join(UPLOADS_DIR, path.basename(image)), { force: true }).catch(() => {});
    }
  }
}

// Delete sandboxes older than a day: their accounts, listings and photos.
async function expireSandboxes(db) {
  const cutoff = new Date(Date.now() - SANDBOX_TTL);
  const expired = await db.collection('users')
    .find({ sandbox: { $ne: null }, createdAt: { $lt: cutoff } }).toArray();
  if (!expired.length) return;

  const sandboxes = expired.map(u => u.sandbox);
  const listings = await db.collection('listings').find({ sandbox: { $in: sandboxes } }).toArray();
  for (const listing of listings) await removeListingPhotos(listing);
  await db.collection('listings').deleteMany({ sandbox: { $in: sandboxes } });
  await db.collection('conversations').deleteMany({ sandbox: { $in: sandboxes } });
  await db.collection('messages').deleteMany({ sandbox: { $in: sandboxes } });
  await db.collection('users').deleteMany({ sandbox: { $in: sandboxes } });
}

// A seed account is shared by every visitor, so signing in to one gives a
// private copy of it: same name and listings, a fresh sandbox, and a password
// nobody knows.
async function cloneSeedUser(db, seedUser) {
  await expireSandboxes(db);

  const sandbox = crypto.randomUUID();
  const seedId = String(seedUser._id);
  const username = `${seedUser.username}-${crypto.randomBytes(3).toString('hex')}`;
  const { _id, password, ...profile } = seedUser;
  const result = await db.collection('users').insertOne({
    ...profile,
    username,
    password: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), SALT_ROUNDS),
    favoriteListings: [...(seedUser.favoriteListings || [])],
    sandbox,
    clonedFrom: seedId,
    createdAt: new Date(),
  });

  const sellerId = String(result.insertedId);
  const seedListings = await db.collection('listings').find({ sellerId: seedId, sandbox: null }).toArray();
  if (seedListings.length) {
    await db.collection('listings').insertMany(seedListings.map(({ _id, ...listing }) => ({
      ...listing,
      sellerId,
      username,
      images: [...(listing.images || [])],
      favoriteUsers: [...(listing.favoriteUsers || [])],
      sandbox,
    })));
  }

  const clone = await db.collection('users').findOne({ _id: result.insertedId });
  if (seedUser.username === DEMO_USERNAME) await seedDemoInbox(db, clone);
  return clone;
}

// Before sandboxes, visitors wrote straight into the shared data: their
// accounts and listings, and edits to the demo account's own listings, all
// look like seed rows. Once per database, delete every row without a sandbox
// so the seed is rebuilt from the code on the same boot. The seed only adds
// to a seller with no listings, so a change to existing seed rows ships with
// a new marker; the last one moved the demo account's email from a real
// company's domain to example.com and gave every seed listing the `location`
// point that ?near searches (2026-12-11).
const RESET_MARKER = 'shared-data-reset-2026-12-email-and-location';

async function resetSharedDataOnce(db) {
  const meta = db.collection('meta');
  if (await meta.findOne({ name: RESET_MARKER })) return;
  await db.collection('listings').deleteMany({ sandbox: null });
  await db.collection('users').deleteMany({ sandbox: null });
  await meta.insertOne({ name: RESET_MARKER, at: new Date() });
}

module.exports = {
  UPLOADS_DIR,
  SANDBOX_TTL,
  visibleListings,
  removeListingPhotos,
  expireSandboxes,
  cloneSeedUser,
  resetSharedDataOnce,
};
