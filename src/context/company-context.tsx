
"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { Company } from "@/lib/company-config";
import { getFirebaseInstances } from "@/lib/firebase";
import { collection, getDocs, doc, writeBatch } from "firebase/firestore";


interface CompanyContextType {
  company: Company | null;
  companies: Company[];
  loading: boolean;
  selectCompany: (companyId: string) => void;
  getCompanyByCuit: (cuit: string) => Company | null;
  clearCompany: () => void;
}

const CompanyContext = createContext<CompanyContextType | null>(null);

const SELECTED_COMPANY_ID_KEY = "selectedCompanyId";
const COMPANIES_CONFIG_KEY = "companiesConfig";

// Default config for the main company. This is the bootstrap config.
const AGROMEL_DEFAULT_CONFIG: Company = {
    id: 'agromel',
    name: 'AgroMel',
    cuit: '20165475535',
    config: {
        projectId: "adminlite-9j4ln",
        appId: "1:778114961391:web:1acc2363424c757019f01a",
        storageBucket: "adminlite-9j4ln.appspot.com",
        apiKey: "AIzaSyDx-xHsenvXbNrZIFShKuTzeisHh3sq8DI",
        authDomain: "adminlite-9j4ln.firebaseapp.com",
        messagingSenderId: "778114961391"
    },
};

export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    let finalCompaniesList: Company[] = [];
    try {
        console.log("Fetching company config from primary database (AgroMel)...");
        const { db } = getFirebaseInstances(AGROMEL_DEFAULT_CONFIG);
        const configCollectionRef = collection(db, "companies_config");
        const querySnapshot = await getDocs(configCollectionRef);

        if (querySnapshot.empty) {
            console.log("No company config found in Firestore, seeding with default.");
            const batch = writeBatch(db);
            const docRef = doc(configCollectionRef, AGROMEL_DEFAULT_CONFIG.id);
            batch.set(docRef, AGROMEL_DEFAULT_CONFIG);
            await batch.commit();
            finalCompaniesList = [AGROMEL_DEFAULT_CONFIG];
        } else {
            finalCompaniesList = querySnapshot.docs.map(doc => doc.data() as Company);
        }

        localStorage.setItem(COMPANIES_CONFIG_KEY, JSON.stringify(finalCompaniesList));
        setCompanies(finalCompaniesList);

        const storedCompanyId = sessionStorage.getItem(SELECTED_COMPANY_ID_KEY);
        if (storedCompanyId) {
            const foundCompany = finalCompaniesList.find((c: Company) => c.id === storedCompanyId) || null;
            setCompany(foundCompany);
        }

    } catch (error) {
        console.error("Error fetching company configurations:", error);
        // Fallback to local storage if firestore fails
        const storedCompaniesRaw = localStorage.getItem(COMPANIES_CONFIG_KEY);
        if(storedCompaniesRaw) {
            setCompanies(JSON.parse(storedCompaniesRaw));
        } else {
            setCompanies([AGROMEL_DEFAULT_CONFIG]);
        }
    } finally {
        setLoading(false);
    }
}, []);


  useEffect(() => {
    fetchCompanies();
  }, [fetchCompanies]);

  const selectCompany = (companyId: string) => {
    const newCompany = companies.find(c => c.id === companyId) || null;
    setCompany(newCompany);
    if (newCompany) {
      sessionStorage.setItem(SELECTED_COMPANY_ID_KEY, companyId);
    } else {
      sessionStorage.removeItem(SELECTED_COMPANY_ID_KEY);
    }
  };

  const getCompanyByCuit = (cuit: string): Company | null => {
      return companies.find(c => c.cuit === cuit) ?? null;
  };

  const clearCompany = () => {
    setCompany(null);
    sessionStorage.removeItem(SELECTED_COMPANY_ID_KEY);
  };


  return (
    <CompanyContext.Provider value={{ company, companies, loading, selectCompany, getCompanyByCuit, clearCompany }}>
      {children}
    </CompanyContext.Provider>
  );
};

export const useCompany = () => {
  const context = useContext(CompanyContext);
  if (!context) {
    throw new Error("useCompany must be used within a CompanyProvider");
  }
  return context;
};
