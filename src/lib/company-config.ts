// This file defines the Typescript type for a Company configuration.
// The actual company data is now fetched from the 'companies_config' collection in Firestore.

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
