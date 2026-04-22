// =============================================================================
// MINDI — MongoDB Connection Singleton
// Uses a module-level cached promise so hot-reload doesn't open new connections.
// Server-side ONLY — never import in client (browser) code.
//
// What moved here from Firestore:
//   nodes, versions, ingestJobs, alerts, automationTasks,
//   styleProposals, shares, devices, collabSessions, sandboxes
//
// What stays in Firestore:
//   auditLog  (immutability enforced by Firestore security rules)
//   users     (profile + style_fingerprint — lightweight doc)
// =============================================================================

import { MongoClient, type Db } from 'mongodb';

const URI    = process.env.MONGODB_URI!;
const DB_NAME = process.env.MONGODB_DB_NAME ?? 'mindi';

if (!URI) {
  throw new Error(
    'MONGODB_URI is not set.\n' +
    '1. Rotate your password at cloud.mongodb.com → Database Access → Edit User\n' +
    '2. Paste the new connection string into .env.local as MONGODB_URI'
  );
}

// Module-level cache — persists across hot reloads in dev
declare global {
  // eslint-disable-next-line no-var
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

let client: MongoClient;
let clientPromise: Promise<MongoClient>;

if (process.env.NODE_ENV === 'development') {
  // In dev, use a global so the value is preserved across HMR reloads
  if (!global._mongoClientPromise) {
    client = new MongoClient(URI);
    global._mongoClientPromise = client.connect();
  }
  clientPromise = global._mongoClientPromise;
} else {
  // In production, never use a global
  client = new MongoClient(URI);
  clientPromise = client.connect();
}

export async function getDb(): Promise<Db> {
  const c = await clientPromise;
  return c.db(DB_NAME);
}

export default clientPromise;
