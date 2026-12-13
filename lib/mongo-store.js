import { MongoClient } from 'mongodb';

/**
 * MongoDB persistence for accounts, environments, shares and settings.
 *
 * The auth service keeps a synchronous in-memory snapshot so request handling
 * stays simple; every mutation is mirrored here and the JSON files in
 * <dataDir>/auth are kept as a local backup.
 */
export function createMongoStore({ uri, dbName = 'realtime_clipboard', logger = console }) {
  let client = null;
  let db = null;

  async function connect() {
    if (client) return db;
    client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });
    await client.connect();
    db = client.db(dbName);
    await Promise.all([
      db.collection('users').createIndex({ id: 1 }),
      db.collection('shares').createIndex({ token: 1 }),
      db.collection('shares').createIndex({ slug: 1 }),
      db.collection('environments').createIndex({ name: 1 }),
    ]).catch((error) => {
      logger.warn('[mongo] Cannot create indexes:', error.message);
    });
    logger.log(`[mongo] Connected to ${dbName}`);
    return db;
  }

  async function replaceAll(collectionName, docs) {
    const collection = db.collection(collectionName);
    if (!docs.length) {
      await collection.deleteMany({});
      return;
    }
    await collection.bulkWrite(
      docs.map((doc) => ({
        replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true },
      })),
      { ordered: false }
    );
    await collection.deleteMany({ _id: { $nin: docs.map((doc) => doc._id) } });
  }

  async function loadAll() {
    const [userDocs, environmentDocs, shareDocs] = await Promise.all([
      db.collection('users').find({}).toArray(),
      db.collection('environments').find({}).toArray(),
      db.collection('shares').find({}).toArray(),
    ]);

    const users = userDocs.map(({ _id, ...user }) => ({ ...user, id: user.id || _id }));
    const environments = {};
    for (const { _id, ...record } of environmentDocs) {
      const name = record.name || _id;
      delete record.name;
      environments[name] = record;
    }
    const shares = shareDocs.map(({ _id, ...share }) => ({ ...share, id: share.id || _id }));
    return { users, environments, shares };
  }

  async function saveUsers(users) {
    await replaceAll(
      'users',
      users.map((user) => ({ ...user, _id: user.id }))
    );
  }

  async function saveEnvironments(environments) {
    await replaceAll(
      'environments',
      Object.entries(environments).map(([name, record]) => ({ ...record, name, _id: name }))
    );
  }

  async function saveShares(shares) {
    await replaceAll(
      'shares',
      shares.map((share) => ({ ...share, _id: share.id }))
    );
  }

  async function getSetting(key) {
    const doc = await db.collection('settings').findOne({ _id: key });
    return doc ? doc.value : null;
  }

  async function saveSetting(key, value) {
    await db.collection('settings').replaceOne({ _id: key }, { _id: key, value }, { upsert: true });
  }

  async function close() {
    if (client) {
      await client.close();
      client = null;
      db = null;
    }
  }

  return {
    connect,
    loadAll,
    saveUsers,
    saveEnvironments,
    saveShares,
    getSetting,
    saveSetting,
    close,
    get databaseName() {
      return dbName;
    },
  };
}
