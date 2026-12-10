const { MongoClient } = require('mongodb');
const { MemoryDb } = require('./memoryDb');
const { ensureDemoData } = require('./seed');
const { ensureMoreSellers } = require('./seedMore');
const { resetSharedDataOnce } = require('./sandbox');

const uri = process.env.MONGODB_URI;
const dbName = process.env.DB_NAME || 'bargain';

let dbPromise;

// Use a real cluster when one is configured and reachable; otherwise fall back
// to the in-memory store so the public demo always works.
async function openDB() {
  if (!uri) {
    console.log('No MONGODB_URI set — using the in-memory demo store.');
    return new MemoryDb();
  }
  try {
    console.log('Connecting to MongoDB...');
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    console.log('MongoDB connected');
    return client.db(dbName);
  } catch (err) {
    console.warn(`MongoDB unreachable (${err.message}) — using the in-memory demo store.`);
    return new MemoryDb();
  }
}

async function getDB() {
  if (!dbPromise) {
    dbPromise = openDB()
      .then(async db => {
        await resetSharedDataOnce(db);
        await ensureDemoData(db);
        await ensureMoreSellers(db);
        return db;
      })
      .catch(err => {
        dbPromise = null;
        throw err;
      });
  }
  return dbPromise;
}

module.exports = { getDB };
