// =============================================================================
// MINDI — GET /api/ingest/[jobId]  — Poll ingest job status from MongoDB
// =============================================================================
import { NextRequest, NextResponse } from 'next/server';
import { adminAuth } from '@/app/lib/firebase-admin';
import connectMongoose from '@/lib/mongodb/mongoose';
import { IngestJobModel } from '@/lib/mongodb/models';

export async function GET(req: NextRequest, { params }: { params: { jobId: string } }) {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer '))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let uid: string;
  try { uid = (await adminAuth.verifyIdToken(auth.slice(7))).uid; }
  catch { return NextResponse.json({ error: 'Invalid token' }, { status: 401 }); }

  await connectMongoose();

  const job = await IngestJobModel.findOne({ _id: params.jobId, userId: uid }).lean();
  if (!job) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  return NextResponse.json({ ...(job as any), id: String((job as any)._id), _id: undefined });
}
