# Mindi — MongoDB Migration Architecture

## What moved where

```
┌─────────────────────────────────────────────────────────────────┐
│  FIREBASE (kept)                                                │
│                                                                 │
│  Firebase Auth      ← Login, Google OAuth, TOTP 2FA            │
│  Firebase Storage   ← Encrypted file blobs, exports             │
│  Firestore          ← auditLog (immutable), users/profile       │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│  MONGODB (new)                                                  │
│                                                                 │
│  BrainNode          ← All knowledge nodes                       │
│  NodeVersion        ← Node version history                      │
│  IngestJob          ← Upload pipeline status                    │
│  Alert              ← Proactivity alerts                        │
│  AutomationTask     ← Second Me tasks                          │
│  StyleProposal      ← Adaptive identity proposals               │
│  Share              ← Brain Link snippets                       │
│  Device             ← Cross-device heartbeats                   │
│  CollabSession      ← Brain-to-brain sessions                   │
│  SandboxNode        ← Collaboration sandbox content             │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│  IndexedDB (unchanged — client only)                            │
│                                                                 │
│  vectors            ← BGE-M3 embeddings (never cloud)           │
│  hashes             ← Content hash dedup registry               │
└─────────────────────────────────────────────────────────────────┘
```

## Why auditLog stays in Firestore

Firestore security rules can enforce `allow update, delete: if false` at the
database rule level — MongoDB can only enforce this via application code, which
can be bypassed by a compromised admin credential. The Trust Covenant requires
immutability to be cryptographically enforced at the storage layer.

## Connection flow

```
Browser
  │ Firebase Auth (getIdToken)
  ▼
Next.js API Route
  │ adminAuth.verifyIdToken()      ← Firebase Admin SDK
  │ connectMongoose()              ← Mongoose singleton
  ▼
MongoDB Atlas
  Collections: BrainNode, IngestJob, etc.

  ┐ AuditLog writes still go to:
  └─► Firestore (adminDb.collection('users').doc(uid).collection('auditLog'))
```

## API routes added for MongoDB

| Route | Method | Purpose |
|---|---|---|
| `/api/nodes` | GET | List user's brain nodes from MongoDB |
| `/api/nodes/[id]` | PATCH | Update node fields (archive, tags) |
| `/api/nodes/connect` | POST | Create edge between two nodes |
| `/api/ingest` | POST | Start ingest job (writes IngestJob to MongoDB) |
| `/api/ingest/[jobId]` | GET | Poll ingest job status |

## Real-time vs polling

Firestore onSnapshot → replaced by 5-second polling via `/api/nodes`.
For production: upgrade to Next.js Server-Sent Events or WebSocket for
sub-second graph updates.
