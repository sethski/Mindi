# MINDI Phase 1 — Firebase Storage Rules + Structure

## Folder Structure
```
gs://{bucket}/
└── users/
    └── {uid}/
        ├── uploads/          Raw uploaded files (pre-ingest)
        │   └── {fileId}      .txt, .md, .pdf, .json — max 50MB each
        ├── encrypted/        Client-side encrypted blobs
        │   └── {fileId}      Any content type — max 100MB each
        └── exports/          Brain export downloads (temp, 1hr TTL)
            └── {exportId}    .json or .md
```

## Rules (deploy via `firebase deploy --only storage`)
```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /users/{userId}/uploads/{fileId} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow write: if request.auth != null
        && request.auth.uid == userId
        && request.resource.size <= 50 * 1024 * 1024
        && request.resource.contentType.matches('(text/.*|application/pdf|application/json)');
      allow delete: if request.auth != null && request.auth.uid == userId;
    }
    match /users/{userId}/encrypted/{fileId} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow write: if request.auth != null
        && request.auth.uid == userId
        && request.resource.size <= 100 * 1024 * 1024;
      allow delete: if request.auth != null && request.auth.uid == userId;
    }
    match /users/{userId}/exports/{exportId} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow write: if false;  // Written by Cloud Functions only
      allow delete: if request.auth != null && request.auth.uid == userId;
    }
    match /{allPaths=**} {
      allow read, write: if false;
    }
  }
}
```
