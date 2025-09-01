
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

// Use a Map to store initialized Firebase app instances.
// The key is the company ID (e.g., 'agromel').
const appInstances = new Map<string, FirebaseInstances>();

// This function is the single source of truth for getting Firebase services for a given company.
export function getFirebaseInstances(company: Company): FirebaseInstances {
    // If an instance for this company already exists, return it.
    if (appInstances.has(company.id)) {
        return appInstances.get(company.id)!;
    }

    const companyConfig = company.config;
    if (!companyConfig) {
        throw new Error(`Configuration for company ID "${company.id}" not found.`);
    }

    const appName = company.id;
    let app: FirebaseApp;

    // Check if an app with this name has already been initialized.
    const existingApp = getApps().find(app => app.name === appName);
    if (existingApp) {
        app = existingApp;
    } else {
        // Initialize a new app if it doesn't exist.
        app = initializeApp(companyConfig, appName);
    }
    
    // Get the Auth and Firestore services for this specific app instance.
    const auth = getAuth(app);
    const db = getFirestore(app);

    // Store the new instances in the map.
    const instances: FirebaseInstances = { app, auth, db };
    appInstances.set(company.id, instances);
    
    return instances;
}

// DEPRECATED: Do not use the global `db` export. 
// It can lead to connecting to the wrong database instance.
// Instead, import `getFirebaseInstances` and get the `db` from there.
// This is left here to avoid breaking existing imports until they are refactored.
let currentDb: Firestore;
try {
    const mainApp = getApps().length > 0 ? getApp() : initializeApp({}); // Fallback
    currentDb = getFirestore(mainApp);
} catch (e) {
    console.error("Could not get a default Firestore instance. This may be expected during initial setup.");
}
export { currentDb as db };
