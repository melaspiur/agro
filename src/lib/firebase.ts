// src/lib/firebase.ts
import { initializeApp, getApp, getApps, FirebaseApp } from "firebase/app";
import { getAuth, Auth } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";
import { COMPANY_CONFIG } from "./company-config";

let app: FirebaseApp;

export function getFirebaseApp(): FirebaseApp {
  if (!getApps().length) {
    const cfg = COMPANY_CONFIG.config;
    if (!cfg || !cfg.apiKey || !cfg.authDomain || !cfg.projectId || !cfg.appId) {
      throw new Error("[Firebase] La configuración de COMPANY_CONFIG.config está incompleta o no está definida.");
    }
    app = initializeApp(cfg);
  } else {
    app = getApp();
  }
  return app;
}

export function getAuthInstance(): Auth {
  return getAuth(getFirebaseApp());
}

export function getDbInstance(): Firestore {
  return getFirestore(getFirebaseApp());
}
