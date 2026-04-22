# =============================================================================
# MINDI Phase 1 — Utils: Firebase Admin DB Helper
# Singleton Firestore client for all Python backend modules.
# =============================================================================

import os
from functools import lru_cache
from loguru import logger


def init_firebase() -> None:
    """Initialize Firebase Admin SDK. Called once on app startup."""
    try:
        import firebase_admin
        from firebase_admin import credentials

        if firebase_admin._apps:
            return  # Already initialized

        # Use service account from environment or file
        sa_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
        if sa_path:
            cred = credentials.Certificate(sa_path)
        else:
            # Try individual env vars (set by Firebase Functions runtime)
            private_key = os.getenv("FIREBASE_PRIVATE_KEY", "")
            client_email = os.getenv("FIREBASE_CLIENT_EMAIL", "")
            
            if not private_key or not client_email:
                raise ValueError("Firebase Admin credentials missing. Set GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_PRIVATE_KEY/FIREBASE_CLIENT_EMAIL in .env")
                
            cred = credentials.Certificate({
                "type": "service_account",
                "project_id": os.getenv("FIREBASE_PROJECT_ID", ""),
                "private_key_id": os.getenv("FIREBASE_PRIVATE_KEY_ID", ""),
                "private_key": private_key.replace("\\n", "\n"),
                "client_email": client_email,
                "client_id": os.getenv("FIREBASE_CLIENT_ID", ""),
                "auth_uri": "https://accounts.google.com/o/oauth2/auth",
                "token_uri": "https://oauth2.googleapis.com/token",
            })

        firebase_admin.initialize_app(cred)
        logger.info("Firebase Admin SDK initialized")

    except Exception as e:
        logger.error(f"Firebase init failed: {e}")
        raise


@lru_cache(maxsize=1)
def get_db():
    """Get Firestore client (cached singleton)."""
    from firebase_admin import firestore
    return firestore.client()
