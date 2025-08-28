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

// This will hold the initialized instances for the CURRENTLY selected company.
let db: Firestore;

// This Map will store initialized Firebase apps by companyId to avoid re-initialization.
const appInstances = new Map<string, FirebaseInstances>();

export function getFirebaseInstances(company: Company): FirebaseInstances {
    if (appInstances.has(company.id)) {
        const instances = appInstances.get(company.id)!;
        db = instances.db; // Ensure the exported db is the correct one
        return instances;
    }

    const companyConfig = company.config;
    if (!companyConfig) {
        throw new Error(`Configuration for company ID "${company.id}" not found.`);
    }

    const appName = company.id;
    let app: FirebaseApp;

    if (getApps().some(app => app.name === appName)) {
        app = getApp(appName);
    } else {
        app = initializeApp(companyConfig, appName);
    }
    
    const auth = getAuth(app);
    const firestoreDb = getFirestore(app);

    const instances: FirebaseInstances = { app, auth, db: firestoreDb };
    appInstances.set(company.id, instances);
    
    db = firestoreDb; // Update the exported db instance

    return instances;
}

// This export remains for any components that need it, but the dynamic nature is handled by getFirebaseInstances
export { db };