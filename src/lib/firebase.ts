
import { initializeApp, getApp, getApps, FirebaseApp } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { COMPANY_CONFIG } from './company-config';

// This function ensures Firebase is initialized only once.
const initializeFirebaseApp = (): FirebaseApp => {
  const apps = getApps();
  if (apps.length > 0) {
    return getApp();
  }
  return initializeApp(COMPANY_CONFIG.config);
};

const app: FirebaseApp = initializeFirebaseApp();
const auth: Auth = getAuth(app);
const db: Firestore = getFirestore(app);

export { app, auth, db };
