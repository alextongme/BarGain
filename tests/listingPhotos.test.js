// Every sample listing has a gallery of its own photos, each one on disk and
// credited, because the Creative Commons licenses ask for it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { MemoryDb } = require('../lib/memoryDb');
const { ensureDemoData } = require('../lib/seed');
const { ensureMoreSellers } = require('../lib/seedMore');
const { PHOTOS } = require('../lib/listingPhotos');

const PUBLIC = path.join(__dirname, '..', 'public');

test('every photo set has three to five photos, each on disk with a full credit', () => {
  for (const [set, photos] of Object.entries(PHOTOS)) {
    assert.ok(photos.length >= 3 && photos.length <= 5, `${set} has ${photos.length} photos`);
    for (const p of photos) {
      assert.match(p.src, /^\/images\/listings\/[a-z0-9-]+\.jpg$/, set);
      assert.ok(fs.existsSync(path.join(PUBLIC, p.src)), `${p.src} is missing`);
      for (const field of ['creator', 'sourceUrl', 'license', 'licenseUrl']) {
        assert.ok(p[field], `${p.src} has no ${field}`);
      }
    }
  }
});

test('every sample listing gets its own set, with one credit per photo', async () => {
  const db = new MemoryDb();
  await ensureDemoData(db);
  await ensureMoreSellers(db);
  const listings = await db.collection('listings').find({}).toArray();

  const firstPhotos = new Set();
  for (const listing of listings) {
    assert.ok(listing.images.length >= 3, listing.title);
    assert.equal(listing.photoCredits.length, listing.images.length, listing.title);
    firstPhotos.add(listing.images[0]);
  }
  assert.equal(firstPhotos.size, listings.length, 'no two listings share a gallery');
  assert.equal(Object.entries(PHOTOS).length, listings.length, 'every photo set is used');
});
