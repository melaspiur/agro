
import { initializeApp, getApp, FirebaseApp, getApps } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { COMPANY_CONFIG } from './company-config';

let app: FirebaseApp;

// This pattern ensures that we initialize the app only once.
if (!getApps().length) {
  app = initializeApp(COMPANY_CONFIG.config);
} else {
  app = getApp();
}

const db: Firestore = getFirestore(app);

// We will get the auth instance on demand to avoid timing issues.
export function getAuthInstance(): Auth {
  return getAuth(app);
}

export { app, db };
