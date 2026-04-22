// =============================================================================
// MINDI — GET /api/nodes  — List brain nodes from MongoDB
//          PATCH /api/nodes — Bulk archive (soft-delete)
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/app/lib/firebase-admin';
import connectMongoose from '@/lib/mongodb/mongoose';
import { BrainNodeModel } from '@/lib/mongodb/models';

export async function GET(req: NextRequest) {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer '))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let uid: string;
  try { uid = (await adminAuth.verifyIdToken(auth.slice(7))).uid; }
  catch { return NextResponse.json({ error: 'Invalid token' }, { status: 401 }); }

  await connectMongoose();

  const nodes = await BrainNodeModel.find({
    userId: uid,
    isArchived: false,
  }).sort({ createdAt: -1 }).lean();

  // Map _id → id for TypeScript type compatibility
  return NextResponse.json(nodes.map(n => ({
    ...n,
    id: String(n._id),
    _id: undefined,
  })));
}
