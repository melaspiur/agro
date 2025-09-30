
import { initializeApp, getApp, getApps, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { COMPANY_CONFIG } from './company-config';

// This pattern ensures that Firebase is initialized only once.
let app: FirebaseApp;
if (!getApps().length) {
  app = initializeApp(COMPANY_CONFIG.config);
} else {
  app = getApp();
}

export const auth: Auth = getAuth(app);
export const db: Firestore = getFirestore(app);
export { app };
