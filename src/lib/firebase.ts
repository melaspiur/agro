import { initializeApp, getApps, getApp, FirebaseApp, deleteApp } from "firebase/app";
import { getAuth, Auth } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";
import { companies } from "./company-config";

interface FirebaseInstances {
    app: FirebaseApp;
    auth: Auth;
    db: Firestore;
}

let instances: FirebaseInstances | null = null;
let currentCompanyId: string | null = null;

export function getFirebaseInstances(companyId: string): FirebaseInstances {
    if (instances && currentCompanyId === companyId) {
        return instances;
    }

    const companyConfig = companies.find(c => c.id === companyId)?.config;
    if (!companyConfig) {
        throw new Error(`Configuration for company ID "${companyId}" not found.`);
    }

    // If there's an old app instance from a different company, delete it.
    if (getApps().length > 0) {
        // In a real multi-tenant app you might manage multiple app instances
        // but for this simpler approach, we tear down the old one.
        const oldApp = getApp();
        if (oldApp.name !== companyId) {
             deleteApp(oldApp).catch(err => console.error("Failed to delete old Firebase app instance", err));
        }
    }
    
    const app = getApps().find(app => app.name === companyId) || initializeApp(companyConfig, companyId);
    const auth = getAuth(app);
    const db = getFirestore(app);

    instances = { app, auth, db };
    currentCompanyId = companyId;
    
    return instances;
}

// Default export is no longer a good pattern here, but we can keep it for any legacy non-dynamic imports
// and have it throw an error to enforce the new pattern.
const getInstancesOrThrow = () => {
    if (!instances) {
        throw new Error("Firebase has not been initialized. Please select a company first.");
    }
    return instances;
};

export const app = () => getInstancesOrThrow().app;
export const auth = () => getInstancesOrThrow().auth;
export const db = () => getInstancesOrThrow().db;
