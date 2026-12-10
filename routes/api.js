const router = require('express').Router();
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { ObjectId } = require('mongodb');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getDB } = require('../lib/dbConnect');
const { ensureDemoData } = require('../lib/seed');
const { UPLOADS_DIR, visibleListings, expireSandboxes, cloneSeedUser } = require('../lib/sandbox');

const SALT_ROUNDS = 10;

// --- File Upload ---
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + '-' + Math.round(Math.random() * 1e6) + ext);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|webp/;
    if (allowed.test(path.extname(file.originalname).toLowerCase()) && allowed.test(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed'));
    }
  },
});

// --- Auth Middleware ---
async function authenticate(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  try {
    const db = await getDB();
    const user = await db.collection('users').findOne({ _id: new ObjectId(req.session.userId) });
    // A seed account (no sandbox) is never signed into directly.
    if (!user || !user.sandbox) return res.status(401).json({ error: 'User not found' });
    req.user = user;
    next();
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
}

// Start a session for a sandboxed user and return them without the hash.
function signIn(req, user) {
  req.session.userId = String(user._id);
  req.session.sandbox = user.sandbox;
  req.session.clonedFrom = user.clonedFrom;
  const { password, ...safeUser } = user;
  return safeUser;
}

// =====================
//   AUTH
// =====================

router.get('/me', authenticate, (req, res) => {
  const { password, ...user } = req.user;
  res.json(user);
});

router.post('/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }
    const db = await getDB();
    let user = await db.collection('users').findOne({ username });
    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    if (!user.sandbox) user = await cloneSeedUser(db, user);
    res.json(signIn(req, user));
  } catch (err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

router.post('/auth/signup', async (req, res) => {
  try {
    const { fullname, username, email, tel, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }
    const db = await getDB();
    await expireSandboxes(db);
    const existing = await db.collection('users').findOne({ username });
    if (existing) {
      return res.status(409).json({ error: 'Username already taken' });
    }
    const result = await db.collection('users').insertOne({
      name: fullname,
      username,
      email,
      tel,
      password: bcrypt.hashSync(password, SALT_ROUNDS),
      favoriteListings: [],
      sandbox: crypto.randomUUID(),
      createdAt: new Date(),
    });
    res.status(201).json({ _id: result.insertedId, username });
  } catch (err) {
    res.status(500).json({ error: 'Signup failed' });
  }
});

router.post('/auth/demo', async (req, res) => {
  try {
    const db = await getDB();
    const user = await cloneSeedUser(db, await ensureDemoData(db));
    res.json(signIn(req, user));
  } catch (err) {
    console.error('Demo login error:', err.message);
    res.status(500).json({ error: 'Demo login failed: ' + err.message });
  }
});

router.post('/auth/logout', (req, res) => {
  req.session.destroy(() => {
    res.status(204).end();
  });
});

// =====================
//   LISTINGS
// =====================

router.get('/listings', async (req, res) => {
  try {
    const db = await getDB();
    const listings = await db.collection('listings').find(visibleListings(req.session)).toArray();
    res.json(listings);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch listings' });
  }
});

router.get('/listings/search', async (req, res) => {
  try {
    const q = req.query.q || '';
    const filter = visibleListings(req.session);
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.title = { $regex: escaped, $options: 'i' };
    }
    const db = await getDB();
    const listings = await db.collection('listings').find(filter).toArray();
    res.json(listings);
  } catch (err) {
    res.status(500).json({ error: 'Search failed' });
  }
});

router.get('/listings/:id', async (req, res) => {
  try {
    const db = await getDB();
    const listing = await db.collection('listings').findOne({
      _id: new ObjectId(req.params.id),
      ...visibleListings(req.session),
    });
    if (!listing) return res.status(404).json({ error: 'Listing not found' });
    res.json(listing);
  } catch (err) {
    res.status(400).json({ error: 'Invalid listing ID' });
  }
});

router.post('/listings', authenticate, upload.array('images', 5), async (req, res) => {
  try {
    const { title, price, quantity, description, category, latitude, longitude } = req.body;
    if (!title || price == null) {
      return res.status(400).json({ error: 'Title and price required' });
    }
    const images = (req.files || []).map(f => '/uploads/' + f.filename);
    const db = await getDB();
    const result = await db.collection('listings').insertOne({
      sellerId: String(req.session.userId),
      username: req.user.username,
      title,
      price: Number(price),
      quantity: Number(quantity) || 1,
      description: description || '',
      category: category || 'other',
      latitude: latitude ? Number(latitude) : null,
      longitude: longitude ? Number(longitude) : null,
      email: req.user.email,
      tel: req.user.tel,
      images,
      favoriteUsers: [],
      createdAt: new Date(),
      sandbox: req.user.sandbox,
    });
    res.status(201).json({ _id: result.insertedId });
  } catch (err) {
    res.status(500).json({ error: 'Could not create listing' });
  }
});

router.put('/listings/:id', authenticate, async (req, res) => {
  try {
    const { title, price, quantity, description, category } = req.body;
    const db = await getDB();
    const result = await db.collection('listings').findOneAndUpdate(
      { _id: new ObjectId(req.params.id), sellerId: String(req.session.userId), sandbox: req.user.sandbox },
      { $set: { title, price: Number(price), quantity: Number(quantity), description, category } },
      { returnDocument: 'after' }
    );
    if (!result) return res.status(404).json({ error: 'Listing not found or not yours' });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: 'Update failed' });
  }
});

router.delete('/listings/:id', authenticate, async (req, res) => {
  try {
    const db = await getDB();
    await db.collection('listings').deleteOne({
      _id: new ObjectId(req.params.id),
      sellerId: String(req.session.userId),
      sandbox: req.user.sandbox,
    });
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: 'Delete failed' });
  }
});

// =====================
//   PROFILE & FAVORITES
// =====================

router.get('/profile', authenticate, async (req, res) => {
  try {
    const db = await getDB();
    const listings = await db.collection('listings')
      .find({ sellerId: String(req.session.userId), sandbox: req.user.sandbox }).toArray();

    const favIds = (req.user.favoriteListings || []).map(id => {
      try { return new ObjectId(id); } catch (e) { return null; }
    }).filter(Boolean);

    const favorites = favIds.length
      ? await db.collection('listings').find({ _id: { $in: favIds }, ...visibleListings(req.session) }).toArray()
      : [];

    const { password, ...user } = req.user;
    res.json({ user, listings, favorites });
  } catch (err) {
    res.status(500).json({ error: 'Could not load profile' });
  }
});

router.post('/favorites/:id', authenticate, async (req, res) => {
  try {
    const db = await getDB();
    const listing = await db.collection('listings').findOne({
      _id: new ObjectId(req.params.id),
      ...visibleListings(req.session),
    });
    if (!listing) return res.status(404).json({ error: 'Listing not found' });
    await db.collection('users').updateOne(
      { _id: new ObjectId(req.session.userId) },
      { $addToSet: { favoriteListings: req.params.id } }
    );
    // Only a listing in the visitor's own sandbox records who is watching it;
    // seed listings stay as they are for everyone else.
    await db.collection('listings').updateOne(
      { _id: listing._id, sandbox: req.user.sandbox },
      { $addToSet: { favoriteUsers: req.user.username } }
    );
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: 'Could not add favorite' });
  }
});

router.delete('/favorites/:id', authenticate, async (req, res) => {
  try {
    const db = await getDB();
    await db.collection('users').updateOne(
      { _id: new ObjectId(req.session.userId) },
      { $pull: { favoriteListings: req.params.id } }
    );
    await db.collection('listings').updateOne(
      { _id: new ObjectId(req.params.id), sandbox: req.user.sandbox },
      { $pull: { favoriteUsers: req.user.username } }
    );
    res.status(204).end();
  } catch (err) {
    res.status(400).json({ error: 'Could not remove favorite' });
  }
});

module.exports = router;
