"use client";

import { initializeApp, getApps, getApp, FirebaseApp, deleteApp } from "firebase/app";
import { getAuth, Auth } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";
import { companies } from "./company-config";

interface FirebaseInstances {
    app: FirebaseApp;
    auth: Auth;
    db: Firestore;
}

// This will hold the initialized instances for the CURRENTLY selected company.
let db: Firestore;

export function getFirebaseInstances(companyId: string): FirebaseInstances {
    const companyConfig = companies.find(c => c.id === companyId)?.config;
    if (!companyConfig) {
        throw new Error(`Configuration for company ID "${companyId}" not found.`);
    }

    // Use the companyId as the app name to manage multiple instances
    const appName = companyId;
    let app: FirebaseApp;

    // Get the app instance if it already exists, otherwise initialize it.
    if (getApps().some(app => app.name === appName)) {
        app = getApp(appName);
    } else {
        app = initializeApp(companyConfig, appName);
    }
    
    const auth = getAuth(app);
    db = getFirestore(app);

    return { app, auth, db };
}

// This export remains for any components that need it, but the dynamic nature is handled by getFirebaseInstances
export { db };
