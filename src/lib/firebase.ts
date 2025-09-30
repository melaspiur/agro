// src/lib/firebase.ts
import { initializeApp, getApp, getApps, FirebaseApp } from "firebase/app";
import { getAuth, Auth } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";
import { COMPANY_CONFIG } from "./company-config";

let app: FirebaseApp;

export function getFirebaseApp(): FirebaseApp {
  if (!getApps().length) {
    const cfg = COMPANY_CONFIG.config;

    // Sanity checks para evitar configs vacías
    for (const k of ["apiKey", "authDomain", "projectId", "appId"] as const) {
      if (!cfg?.[k]) throw new Error(`[Firebase] Falta "${k}" en COMPANY_CONFIG.config`);
    }
    app = initializeApp(cfg);
  } else {
    app = getApp();
  }
  return app;
}

// ¡OJO! No exportes "auth" como constante.
// Siempre devolvé la instancia fresca en el momento de uso.
export function getAuthInstance(): Auth {
  return getAuth(getFirebaseApp());
}

export function getDbInstance(): Firestore {
  return getFirestore(getFirebaseApp());
}
