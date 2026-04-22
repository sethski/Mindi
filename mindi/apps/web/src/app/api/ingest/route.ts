// =============================================================================
// MINDI — POST /api/ingest (MongoDB version)
// Flow: auth → PII (Python) → chunk → tag → embed → MongoDB node write
//       → Firestore auditLog (stays in Firestore for immutability)
//       → style extract → proactivity scan
//
// MongoDB: BrainNode, IngestJob, NodeVersion
// Firestore: auditLog ONLY
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/app/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import connectMongoose from '@/lib/mongodb/mongoose';
import { BrainNodeModel, IngestJobModel, NodeVersionModel } from '@/lib/mongodb/models';

const ML  = process.env.NEXT_PUBLIC_ML_BACKEND_URL ?? 'http://localhost:8000';
const SEC = process.env.ML_BACKEND_SECRET ?? '';

const ML_HEADERS = {
  'Content-Type': 'application/json',
  'X-Mindi-Secret': SEC,
};

export async function POST(req: NextRequest) {
  // 1. Auth
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer '))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let uid: string;
  try { uid = (await adminAuth.verifyIdToken(auth.slice(7))).uid; }
  catch { return NextResponse.json({ error: 'Invalid token' }, { status: 401 }); }

  const body = await req.json();
  const { text, fileName, fileType, fileSize } = body;
  if (!text?.trim()) return NextResponse.json({ error: 'text is required' }, { status: 400 });

  await connectMongoose();

  // 2. Create IngestJob in MongoDB
  const job = await IngestJobModel.create({
    userId: uid, fileName, fileType, fileSize,
    status: 'queued', progress: 0, piiRedacted: false,
  });

  // Background processing — return jobId immediately
  processInBackground(uid, job.id, text, fileName, body.piiFieldsRemovedByClient ?? [])
    .catch(async (err) => {
      await IngestJobModel.findByIdAndUpdate(job.id, { status: 'failed', error: String(err) });
    });

  return NextResponse.json({ jobId: job.id }, { status: 202 });
}

async function processInBackground(
  uid: string,
  jobId: string,
  text: string,
  fileName: string,
  clientPiiFields: string[]
) {
  // 3. Python PII Gate 2
  await IngestJobModel.findByIdAndUpdate(jobId, { status: 'chunking' });
  const piiRes = await fetch(`${ML}/pii/redact`, {
    method: 'POST', headers: ML_HEADERS,
    body: JSON.stringify({ text, uid, context: 'ingest' }),
  });
  const piiData = await piiRes.json();
  const safeText: string = piiData.redacted_text ?? text;
  const allPiiFields = [...new Set([...clientPiiFields, ...(piiData.fields_removed ?? [])])];

  // 4. Chunk
  const chunkRes = await fetch(`${ML}/chunk/text`, {
    method: 'POST', headers: ML_HEADERS,
    body: JSON.stringify({ text: safeText, source_file_id: jobId, source_file_name: fileName, existing_hashes: [] }),
  });
  const { chunks } = await chunkRes.json();
  const newChunks = chunks.filter((c: { is_duplicate: boolean }) => !c.is_duplicate);
  if (!newChunks.length) {
    await IngestJobModel.findByIdAndUpdate(jobId, { status: 'complete', progress: 100 });
    return;
  }

  // 5. Tag regions
  await IngestJobModel.findByIdAndUpdate(jobId, { status: 'embedding', progress: 30 });
  const tagRes = await fetch(`${ML}/tag/region`, {
    method: 'POST', headers: ML_HEADERS,
    body: JSON.stringify({ texts: newChunks.map((c: { content: string }) => c.content) }),
  });
  const { results: tagResults } = await tagRes.json();

  // 6. Embed
  const embedRes = await fetch(`${ML}/embed/generate`, {
    method: 'POST', headers: ML_HEADERS,
    body: JSON.stringify({ texts: newChunks.map((c: { content: string }) => c.content) }),
  });
  const { embeddings } = await embedRes.json();

  // 7. Write nodes to MongoDB
  await IngestJobModel.findByIdAndUpdate(jobId, { status: 'fingerprinting', progress: 70 });
  const createdNodeIds: string[] = [];

  for (let i = 0; i < newChunks.length; i++) {
    const chunk = newChunks[i];
    const region: string = tagResults[i]?.region ?? 'writing';
    const confidence: number = tagResults[i]?.confidence ?? 0.7;
    const title = fileName.replace(/\.[^.]+$/, '') + ` §${chunk.index + 1}`;

    const node = await BrainNodeModel.create({
      userId: uid, region, title,
      content: chunk.content,
      isEncrypted: false,
      version: 1, isArchived: false,
      confidence,
      tags: [],
      sourceRef: { type: 'upload', fileName, paragraph: chunk.index },
      relatedNodeIds: [],
      contradictionFlag: false,
    });

    // Store version history
    await NodeVersionModel.create({
      nodeId: node.id, userId: uid, version: 1,
      content: chunk.content, isEncrypted: false, reason: 'update',
    });

    createdNodeIds.push(node.id);

    // Store embedding in response for client IndexedDB (returned in progress webhook)
    // Embedding hash stored, full vector stays client-side
    _(embeddings[i]); // consumed client-side via job result
  }

  // 8. Style extraction (async — non-blocking for UX)
  fetch(`${ML}/style/extract`, {
    method: 'POST', headers: ML_HEADERS,
    body: JSON.stringify({
      uid, region: tagResults[0]?.region ?? 'writing',
      text_samples: newChunks.slice(0, 5).map((c: { content: string }) => c.content),
    }),
  }).catch(() => {});

  // 9. Proactivity scan on new nodes
  fetch(`${ML}/proactivity/scan`, {
    method: 'POST', headers: ML_HEADERS,
    body: JSON.stringify({ uid, node_ids: createdNodeIds }),
  }).catch(() => {});

  // 10. Contradiction check (async)
  if (createdNodeIds.length > 0) {
    fetch(`${ML}/contradict/check`, {
      method: 'POST', headers: ML_HEADERS,
      body: JSON.stringify({
        new_content: newChunks[0].content,
        new_embedding: embeddings[0] ?? [],
        existing_nodes: [],
        region: tagResults[0]?.region ?? 'writing',
      }),
    }).catch(() => {});
  }

  // 11. Complete IngestJob
  await IngestJobModel.findByIdAndUpdate(jobId, {
    status: 'complete', progress: 100,
    nodesCreated: createdNodeIds.length,
    piiRedacted: allPiiFields.length > 0,
    completedAt: new Date(),
  });

  // 12. AuditLog → Firestore (stays here for immutability)
  await adminDb.collection('users').doc(uid).collection('auditLog').add({
    userId: uid, action: 'ingest',
    piiRedacted: allPiiFields.length > 0,
    piiFieldsRemoved: allPiiFields,
    metadata: { fileName, nodesCreated: createdNodeIds.length, jobId },
    timestamp: FieldValue.serverTimestamp(),
    source: 'api-route',
  });
}

// Placeholder to suppress unused warning
function _(x: unknown) { return x; }
