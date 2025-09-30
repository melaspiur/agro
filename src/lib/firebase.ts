
import { initializeApp, getApp, FirebaseApp, getApps } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { COMPANY_CONFIG } from './company-config';

let app: FirebaseApp;
let auth: Auth;
let db: Firestore;

// This pattern ensures that we initialize the app only once.
if (!getApps().length) {
  app = initializeApp(COMPANY_CONFIG.config);
} else {
  app = getApp();
}

auth = getAuth(app);
db = getFirestore(app);

export { app, auth, db };

export function getAuthInstance(): Auth {
  return auth;
}
