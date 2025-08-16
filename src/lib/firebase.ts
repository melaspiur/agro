import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDx-xHsenvXbNrZIFShKuTzeisHh3sq8DI",
  authDomain: "adminlite-9j4ln.firebaseapp.com",
  projectId: "adminlite-9j4ln",
  storageBucket: "adminlite-9j4ln.firebasestorage.app",
  messagingSenderId: "778114961391",
  appId: "1:778114961391:web:1acc2363424c757019f01a",
  measurementId: ""
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
