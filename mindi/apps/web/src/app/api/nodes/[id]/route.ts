// =============================================================================
// MINDI — PATCH /api/nodes/[id]  — Update a single node (archive, etc.)
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/app/lib/firebase-admin';
import connectMongoose from '@/lib/mongodb/mongoose';
import { BrainNodeModel } from '@/lib/mongodb/models';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer '))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let uid: string;
  try { uid = (await adminAuth.verifyIdToken(auth.slice(7))).uid; }
  catch { return NextResponse.json({ error: 'Invalid token' }, { status: 401 }); }

  const body = await req.json();
  // Only allow safe field updates — never allow userId, content, or version change
  const allowed = ['isArchived', 'tags', 'title', 'contradictionFlag'];
  const update: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in body) update[key] = body[key];
  }

  await connectMongoose();

  const node = await BrainNodeModel.findOneAndUpdate(
    { _id: params.id, userId: uid },  // Ownership check
    { $set: update },
    { new: true }
  );

  if (!node) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ id: String(node._id), ...node.toObject(), _id: undefined });
}
