
// This file defines the Typescript type for a Company configuration.
// The actual company data is now managed via the Setup page and stored in Firestore.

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

// New central configuration pointing to the unauthenticated Firebase project.
export const COMPANY_CATALOG_CONFIG: Company = {
    id: 'agromenu-catalog', // Unique ID for this special config
    name: 'Company Catalog',
    cuit: '00000000000', // Placeholder CUIT
    config: {
        apiKey: "AIzaSyCPiMgTcPgJJVCVc9UtUZ7C5U4ECIFkDI8",
        authDomain: "agromenu-ccb11.firebaseapp.com",
        projectId: "agromenu-ccb11",
        storageBucket: "agromenu-ccb11.appspot.com",
        messagingSenderId: "1058404932388",
        appId: "1:1058404932388:web:5f796a1d19ef455b3b31b1",
    },
};
