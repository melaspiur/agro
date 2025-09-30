import { initializeApp, getApp, FirebaseApp, getApps } from 'firebase/app';
import { getAuth, Auth } from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import { COMPANY_CONFIG } from './company-config';

// --- Initialize Firebase and export instances ---
// This pattern ensures that Firebase is initialized only once.

const appName = COMPANY_CONFIG.id;
let app: FirebaseApp;
let auth: Auth;
let db: Firestore;

// Check if the app is already initialized to prevent errors
if (!getApps().some(existingApp => existingApp.name === appName)) {
  app = initializeApp(COMPANY_CONFIG.config, appName);
} else {
  app = getApp(appName);
}

auth = getAuth(app);
db = getFirestore(app);

export { app, auth, db };
