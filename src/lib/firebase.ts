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

// This Map will store initialized Firebase apps by companyId to avoid re-initialization.
const appInstances = new Map<string, FirebaseInstances>();

// This function will return the Firestore instance for the currently selected company.
// It relies on the CompanyProvider to have the correct company context.
// NOTE: This approach has limitations and is a simplification for this specific app structure.
// A more robust multi-tenant solution might handle this differently on the backend.
let currentDb: Firestore;

export function getFirebaseInstances(company: Company): FirebaseInstances {
    if (appInstances.has(company.id)) {
        const instances = appInstances.get(company.id)!;
        currentDb = instances.db; // Ensure the exported db is the correct one
        return instances;
    }

    const companyConfig = company.config;
    if (!companyConfig) {
        throw new Error(`Configuration for company ID "${company.id}" not found.`);
    }

    const appName = company.id;
    let app: FirebaseApp;

    // Check if the app is already initialized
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
    
    currentDb = firestoreDb; // Update the exported db instance

    return instances;
}

// Export a getter function for the database to ensure components get the right instance.
export const getDb = () => {
  if (!currentDb) {
    // This might happen on initial load before a company is selected.
    // It's a fallback, but the UI should prevent operations until a company is selected.
    // console.warn("Firestore 'db' accessed before a company was selected.");
  }
  return currentDb;
};

// The direct export of 'db' is problematic in a dynamic context.
// However, many components in the existing codebase rely on it.
// We will keep it but rely on getFirebaseInstances to update it.
export { currentDb as db };
