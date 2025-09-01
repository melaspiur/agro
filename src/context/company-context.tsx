
"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { Company } from "@/lib/company-config";
import { getFirebaseInstances } from "@/lib/firebase";
import { collection, getDocs, doc, setDoc } from "firebase/firestore";


interface CompanyContextType {
  company: Company | null;
  companies: Company[];
  loading: boolean;
  selectCompany: (companyId: string) => void;
  getCompanyByCuit: (cuit: string) => Company | null;
  clearCompany: () => void;
  fetchCompanies: () => Promise<void>;
}

const CompanyContext = createContext<CompanyContextType | null>(null);

const SELECTED_COMPANY_ID_KEY = "selectedCompanyId";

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


export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    let finalCompaniesList: Company[] = [];
    try {
        // Always use COMPANY_CATALOG_CONFIG to fetch the list of companies
        const { db } = getFirebaseInstances(COMPANY_CATALOG_CONFIG);
        const configCollectionRef = collection(db, "companies_config");
        const querySnapshot = await getDocs(configCollectionRef);

        if (querySnapshot.empty) {
            console.warn("Company config collection is empty.");
        } else {
            finalCompaniesList = querySnapshot.docs.map(doc => doc.data() as Company);
        }
        
        setCompanies(finalCompaniesList);

        const storedCompanyId = sessionStorage.getItem(SELECTED_COMPANY_ID_KEY);
        if (storedCompanyId) {
            const foundCompany = finalCompaniesList.find((c: Company) => c.id === storedCompanyId) || null;
            setCompany(foundCompany);
        }

    } catch (error) {
        console.error("Critical Error: Could not fetch company configurations:", error);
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
      const foundCompany = companies.find(c => c.cuit === cuit) ?? null;
      if (foundCompany) {
        selectCompany(foundCompany.id);
      }
      return foundCompany;
  };

  const clearCompany = () => {
    setCompany(null);
    sessionStorage.removeItem(SELECTED_COMPANY_ID_KEY);
  };


  return (
    <CompanyContext.Provider value={{ company, companies, loading, selectCompany, getCompanyByCuit, clearCompany, fetchCompanies }}>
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
