"use client";

import { initializeApp, getApps, getApp, FirebaseApp } from "firebase/app";
import { getAuth, Auth } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";
import type { Company } from "./company-config";

interface FirebaseInstances {
    app: FirebaseApp;
    auth: Auth;
    db: Firestore;
}

const appInstances = new Map<string, FirebaseInstances>();

let currentDb: Firestore;

export function getFirebaseInstances(company: Company): FirebaseInstances {
    if (appInstances.has(company.id)) {
        const instances = appInstances.get(company.id)!;
        currentDb = instances.db; 
        return instances;
    }

    const companyConfig = company.config;
    if (!companyConfig) {
        throw new Error(`Configuration for company ID "${company.id}" not found.`);
    }

    const appName = company.id;
    let app: FirebaseApp;

    const existingApp = getApps().find(app => app.name === appName);
    if (existingApp) {
        app = existingApp;
    } else {
        app = initializeApp(companyConfig, appName);
    }
    
    const auth = getAuth(app);
    const firestoreDb = getFirestore(app);

    const instances: FirebaseInstances = { app, auth, db: firestoreDb };
    appInstances.set(company.id, instances);
    
    currentDb = firestoreDb; 

    return instances;
}

export const getDb = () => {
  if (!currentDb) {
  }
  return currentDb;
};

export { currentDb as db };
