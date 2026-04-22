// =============================================================================
// MINDI — Mongoose Connection Helper
// Wraps Mongoose connect with hot-reload safety for Next.js.
// Import this at the top of any API route that uses Mongoose models.
// =============================================================================

import mongoose from 'mongoose';

const URI = process.env.MONGODB_URI!;

if (!URI) throw new Error('MONGODB_URI not set in .env.local');

declare global {
  // eslint-disable-next-line no-var
  var _mongooseConnection: typeof mongoose | undefined;
}

async function connectMongoose(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState >= 1) return mongoose;

  // Reuse cached connection across hot reloads
  if (global._mongooseConnection) return global._mongooseConnection;

  const conn = await mongoose.connect(URI, {
    dbName: process.env.MONGODB_DB_NAME ?? 'mindi',
    bufferCommands: false,
  });

  if (process.env.NODE_ENV !== 'production') {
    global._mongooseConnection = conn;
  }

  return conn;
}

export default connectMongoose;
