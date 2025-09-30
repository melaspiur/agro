
import { initializeApp, getApp, FirebaseApp, getApps } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { COMPANY_CONFIG } from './company-config';

let app: FirebaseApp;
let auth: Auth;
let db: Firestore;

// This function ensures that Firebase is initialized only once and returns the instances.
export function getFirebaseInstances() {
  if (!app) {
    const appName = COMPANY_CONFIG.id;
    // Check if the app is already initialized, otherwise initialize it.
    // This is the standard way to handle HMR (Hot Module Replacement) in Next.js
    if (!getApps().some(existingApp => existingApp.name === appName)) {
      app = initializeApp(COMPANY_CONFIG.config, appName);
    } else {
      app = getApp(appName);
    }
    auth = getAuth(app);
    db = getFirestore(app);
  }
  return { app, auth, db };
}
