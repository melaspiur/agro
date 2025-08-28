// In a real application, this data would likely come from a secure API endpoint
// or a central configuration management system, not be hardcoded in the client.

export const companies = [
  {
    id: "agromel",
    name: "AgroMel",
    cuit: "30708090105",
    config: {
      projectId: "adminlite-9j4ln",
      appId: "1:778114961391:web:1acc2363424c757019f01a",
      storageBucket: "adminlite-9j4ln.appspot.com",
      apiKey: "AIzaSyDx-xHsenvXbNrZIFShKuTzeisHh3sq8DI",
      authDomain: "adminlite-9j4ln.firebaseapp.com",
      messagingSenderId: "778114961391",
    },
  },
  {
    id: "empresa-b",
    name: "Empresa B (Ejemplo)",
    cuit: "30123456789",
    config: {
      // Replace with the actual Firebase config for Empresa B
      projectId: "empresa-b-project-id",
      appId: "empresa-b-app-id",
      storageBucket: "empresa-b.appspot.com",
      apiKey: "AIzaSy_EMPRESA_B_API_KEY",
      authDomain: "empresa-b.firebaseapp.com",
      messagingSenderId: "123456789012",
    },
  },
  // Add other companies here
];

export type Company = typeof companies[0];