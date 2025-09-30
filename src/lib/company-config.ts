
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
        "projectId": "adminlite-9j4ln",
        "appId": "1:778114961391:web:1acc2363424c757019f01a",
        "apiKey": "AIzaSyDx-xHsenvXbNrZIFShKuTzeisHh3sq8DI",
        "authDomain": "adminlite-9j4ln.firebaseapp.com",
        "storageBucket": "adminlite-9j4ln.appspot.com",
        "messagingSenderId": "778114961391",
    },
};
