// =============================================================================
// MINDI — POST /api/nodes/connect  — Drag-to-Connect: add edge between nodes
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/app/lib/firebase-admin';
import connectMongoose from '@/lib/mongodb/mongoose';
import { BrainNodeModel } from '@/lib/mongodb/models';

export async function POST(req: NextRequest) {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer '))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let uid: string;
  try { uid = (await adminAuth.verifyIdToken(auth.slice(7))).uid; }
  catch { return NextResponse.json({ error: 'Invalid token' }, { status: 401 }); }

  const { sourceId, targetId } = await req.json();
  if (!sourceId || !targetId)
    return NextResponse.json({ error: 'sourceId and targetId required' }, { status: 400 });

  await connectMongoose();

  // Verify both nodes belong to this user
  const [source, target] = await Promise.all([
    BrainNodeModel.findOne({ _id: sourceId, userId: uid }),
    BrainNodeModel.findOne({ _id: targetId, userId: uid }),
  ]);

  if (!source || !target)
    return NextResponse.json({ error: 'Nodes not found or not yours' }, { status: 404 });

  // Add bidirectional edge (addToSet prevents duplicates)
  await Promise.all([
    BrainNodeModel.findByIdAndUpdate(sourceId, { $addToSet: { relatedNodeIds: targetId } }),
    BrainNodeModel.findByIdAndUpdate(targetId, { $addToSet: { relatedNodeIds: sourceId } }),
  ]);

  return NextResponse.json({ connected: true });
}
