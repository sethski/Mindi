# Mindi — All Phases + MongoDB Brain Storage

## Structure
```
mindi-all-phases-mongo/
├── README.md                       ← Start here
├── docs/
│   ├── mongodb-architecture.md     ← What moved where and why
│   ├── phase1-checklist.md
│   ├── phase2-checklist.md
│   ├── phase3-checklist.md
│   └── phase4-checklist.md
└── mindi/                          ← Complete codebase
    ├── apps/web/src/lib/mongodb/   ← NEW: Mongoose client + all models
    ├── apps/web/src/app/api/nodes/ ← NEW: CRUD routes for MongoDB nodes
    ├── apps/web/                   ← Next.js 14 PWA
    ├── apps/desktop/               ← Electron
    ├── apps/mobile/                ← Capacitor
    ├── backend/functions/          ← Python FastAPI ML backend
    ├── extensions/browser/         ← Chrome extension
    ├── shared/                     ← Types + constants
    └── scripts/                    ← setup, deploy, validate
```

## ⚠️ Before running — set your MongoDB password
1. Rotate at cloud.mongodb.com → Database Access → Edit user → Generate New Password
2. `cp mindi/.env.example mindi/.env.local`
3. Set `MONGODB_URI=mongodb+srv://sethbplanco_db_user:NEW_PASSWORD@cluster0.tymkwsh.mongodb.net/mindi?...`
4. Fill remaining Firebase + OpenRouter values

## Quick start
```bash
cd mindi
cp .env.example .env.local   # fill MongoDB + Firebase + OpenRouter
pnpm install
bash scripts/setup.sh
bash scripts/deploy-firebase.sh
bash scripts/build-web.sh dev
```

# Mindi
