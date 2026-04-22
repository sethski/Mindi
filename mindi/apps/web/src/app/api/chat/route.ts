// =============================================================================
// MINDI — POST /api/chat (MongoDB version)
// Retrieves brain nodes from MongoDB for RAG context.
// AuditLog written to Firestore.
// =============================================================================

import { NextRequest, NextResponse } from 'next/server';
import { adminAuth, adminDb } from '@/app/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { callLlm, MODEL_ROUTING } from '@/app/lib/openrouter';
import { clientPiiScan } from '@/app/lib/trust';
import connectMongoose from '@/lib/mongodb/mongoose';
import { BrainNodeModel } from '@/lib/mongodb/models';

const ML  = process.env.NEXT_PUBLIC_ML_BACKEND_URL ?? 'http://localhost:8000';
const SEC = process.env.ML_BACKEND_SECRET ?? '';

export async function POST(req: NextRequest) {
  const auth = req.headers.get('Authorization');
  if (!auth?.startsWith('Bearer '))
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let uid: string;
  try { uid = (await adminAuth.verifyIdToken(auth.slice(7))).uid; }
  catch { return NextResponse.json({ error: 'Invalid token' }, { status: 401 }); }

  const { query, history = [], relevantNodeIds = [] } = await req.json();
  if (!query?.trim()) return NextResponse.json({ error: 'query is required' }, { status: 400 });

  // 1. PII redact query — Python Gate 2
  let safeQuery = clientPiiScan(query).redactedText;
  try {
    const piiRes = await fetch(`${ML}/pii/redact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Mindi-Secret': SEC },
      body: JSON.stringify({ text: safeQuery, uid, context: 'rag_query' }),
    });
    if (piiRes.ok) safeQuery = (await piiRes.json()).redacted_text ?? safeQuery;
  } catch { /* client-side redact already applied */ }

  await connectMongoose();

  // 2. Fetch relevant nodes from MongoDB
  let nodes;
  if (relevantNodeIds.length > 0) {
    nodes = await BrainNodeModel.find({
      _id: { $in: relevantNodeIds },
      userId: uid,
      isArchived: false,
      isEncrypted: false,
    }).limit(10).lean();
  } else {
    // Fallback: most recent non-encrypted nodes
    nodes = await BrainNodeModel.find({
      userId: uid, isArchived: false, isEncrypted: false,
    }).sort({ createdAt: -1 }).limit(10).lean();
  }

  // 3. Load style fingerprint from Firestore (user profile stays there)
  const userSnap = await adminDb.collection('users').doc(uid).get();
  const fingerprint = userSnap.data()?.style_fingerprint?.overall;

  // 4. Build RAG prompt with [SOURCE N] citations
  const context = nodes
    .map((n, i) => `[SOURCE ${i + 1}] ${n.title} (${n.region}):\n${String(n.content).slice(0, 500)}`)
    .join('\n\n');

  const styleInstruction = fingerprint
    ? `Respond in the user's writing style: ${fingerprint.writing_rhythm ?? ''}. Tone: ${(fingerprint.tone_keywords ?? []).join(', ')}.`
    : 'Respond clearly and helpfully.';

  const systemPrompt = `You are Mindi, an adaptive AI companion. Answer ONLY from the provided knowledge base.
Cite sources as [SOURCE N]. If confidence is low, say so.
${styleInstruction}`;

  const userPrompt = `Knowledge base:\n${context}\n\nQuestion: ${safeQuery}`;

  // 5. Call OpenRouter
  const llmResult = await callLlm({
    task: 'RAG_CHAT',
    messages: [
      { role: 'system', content: systemPrompt },
      ...history.slice(-4).map((m: { role: string; content: string }) => ({ role: m.role as 'user' | 'assistant', content: m.content })),
      { role: 'user', content: userPrompt },
    ],
    maxTokens: 800,
    temperature: 0.3,
    piiRedacted: true,
  });

  // 6. Parse citations [SOURCE N]
  const citations = [];
  const citationRegex = /\[SOURCE (\d+)\]/g;
  let match;
  while ((match = citationRegex.exec(llmResult.content)) !== null) {
    const idx = parseInt(match[1]) - 1;
    if (nodes[idx]) {
      citations.push({
        nodeId: String(nodes[idx]._id),
        nodeTitle: nodes[idx].title,
        region: nodes[idx].region,
        excerpt: String(nodes[idx].content).slice(0, 150),
        paragraph: nodes[idx].sourceRef?.paragraph,
        confidence: nodes[idx].confidence,
        sourceRef: nodes[idx].sourceRef,
      });
    }
  }

  // 7. Audit log → Firestore
  await adminDb.collection('users').doc(uid).collection('auditLog').add({
    userId: uid, action: 'llm_call',
    piiRedacted: true,
    outboundModel: llmResult.model,
    metadata: { feature: 'rag_chat', nodeCount: nodes.length },
    timestamp: FieldValue.serverTimestamp(),
    source: 'api-route',
  });

  return NextResponse.json({
    answer: llmResult.content,
    citations,
    confidence: nodes.length > 0 ? 0.8 : 0.4,
    styleMatchScore: fingerprint?.style_match_score ?? 0.75,
    model: llmResult.model,
  });
}
