
// This file defines the Typescript type for a Company configuration.

export type Company = {
    id: string;
    name: string;
    cuit: string;
    config: {
        projectId: string;
        appId: string;
        storageBucket: string;
        apiKey: string;
        authDomain: string;
        messagingSenderId: string;
    };
};

// This is now the single source of truth for the app's Firebase configuration.
export const COMPANY_CONFIG: Company = {
    id: 'adminliti-9j4ln', // Unique ID for your app
    name: 'AdminLite',
    cuit: '30708090105', // Your company's CUIT
    config: {
        // Replace these with your project's actual Firebase config
        apiKey: "AIzaSyCPiMgTcPgJJVCVc9UtUZ7C5U4ECIFkDI8",
        authDomain: "agromenu-ccb11.firebaseapp.com",
        projectId: "agromenu-ccb11",
        storageBucket: "agromenu-ccb11.appspot.com",
        messagingSenderId: "1058404932388",
        appId: "1:1058404932388:web:5f796a1d19ef455b3b31b1",
    },
};
