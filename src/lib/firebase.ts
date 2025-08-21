import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  "projectId": "adminlite-9j4ln",
  "appId": "1:778114961391:web:1acc2363424c757019f01a",
  "storageBucket": "adminlite-9j4ln.firebasestorage.app",
  "apiKey": "AIzaSyDx-xHsenvXbNrZIFShKuTzeisHh3sq8DI",
  "authDomain": "adminlite-9j4ln.firebaseapp.com",
  "measurementId": "",
  "messagingSenderId": "778114961391"
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
const auth = getAuth(app);
const db = getFirestore(app);

export { app, auth, db };
