// src/lib/firebase.ts
import { initializeApp, getApp, getApps, FirebaseApp } from "firebase/app";
import { getAuth, Auth } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";
import { COMPANY_CONFIG, Company } from "./company-config";

let app: FirebaseApp | undefined;

export function getFirebaseApp(): FirebaseApp {
  if (!app) {
    const cfg = COMPANY_CONFIG?.config ?? {};
    // Sanity checks to prevent empty configs
    for (const k of ["apiKey","authDomain","projectId","appId"] as const) {
      if (!cfg[k]) throw new Error(`[Firebase] Falta "${k}" en COMPANY_CONFIG.config`);
    }
    app = getApps().length ? getApp() : initializeApp(cfg);
  }
  return app!;
}

export function getAuthInstance(): Auth {
  return getAuth(getFirebaseApp());
}

export function getDbInstance(): Firestore {
  return getFirestore(getFirebaseApp());
}

export function getFirebaseInstances(company?: Company) {
    const db = getDbInstance();
    const auth = getAuthInstance();
    return { db, auth };
}
