# Mindi — All Phases + MongoDB Brain Storage

## After unzipping

### Step 1 — Rotate your MongoDB password (REQUIRED)
Your old connection string was sent in plaintext. Before running anything:
1. cloud.mongodb.com → Database Access → Edit your user → Generate New Password
2. Copy the new password

### Step 2 — Fill .env.local
```bash
cp .env.example .env.local
```

Open `.env.local` and update **one line**:
```
MONGODB_URI=mongodb+srv://sethbplanco_db_user:YOUR_NEW_PASSWORD@cluster0.tymkwsh.mongodb.net/mindi?retryWrites=true&w=majority&appName=Cluster0
```
Replace `YOUR_NEW_PASSWORD` with the password you just rotated.
Fill in the other Firebase + OpenRouter values from the previous setup.

### Step 3 — Install and run
```bash
pnpm install
bash scripts/setup.sh
bash scripts/deploy-firebase.sh
bash scripts/build-web.sh dev
```

## What Firebase still does

| Service | Purpose |
|---|---|
| Firebase Auth | Login, Google OAuth, TOTP 2FA |
| Firebase Storage | Encrypted file blobs |
| Firestore | auditLog (immutable) + users/profile |

## What MongoDB now stores

| Collection | Previously |
|---|---|
| BrainNode | Firestore nodes subcollection |
| NodeVersion | Firestore nodes/versions subcollection |
| IngestJob | Firestore ingestJobs |
| Alert | Firestore alerts |
| AutomationTask | Firestore automationTasks |
| StyleProposal | Firestore styleProposals |
| Share | Firestore shares |
| Device | Firestore devices |
| CollabSession | Firestore collabSessions |
| SandboxNode | Firestore sandboxes |

See `docs/mongodb-architecture.md` for the full data flow diagram.
