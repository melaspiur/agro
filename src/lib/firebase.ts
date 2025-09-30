// src/lib/firebase.ts
import { initializeApp, getApp, getApps, FirebaseApp } from "firebase/app";
import { getAuth, Auth } from "firebase/auth";
import { getFirestore, Firestore } from "firebase/firestore";

// This configuration is hardcoded to prevent any possible race conditions or
// import issues that could lead to an unconfigured Firebase app.
const firebaseConfig = {
    apiKey: "AIzaSyCPiMgTcPgJJVCVc9UtUZ7C5U4ECIFkDI8",
    authDomain: "agromenu-ccb11.firebaseapp.com",
    projectId: "agromenu-ccb11",
    storageBucket: "agromenu-ccb11.appspot.com",
    messagingSenderId: "1058404932388",
    appId: "1:1058404932388:web:5f796a1d19ef455b3b31b1",
};

let app: FirebaseApp;
if (!getApps().length) {
    app = initializeApp(firebaseConfig);
} else {
    app = getApp();
}

const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
