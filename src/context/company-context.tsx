
"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { Company } from "@/lib/company-config";
import { getFirebaseInstances } from "@/lib/firebase";
import { collection, getDocs } from "firebase/firestore";


interface CompanyContextType {
  company: Company | null;
  companies: Company[];
  loading: boolean;
  selectCompany: (companyId: string) => void;
  getCompanyByCuit: (cuit: string) => Company | null;
  clearCompany: () => void;
  setCompanies: (companies: Company[]) => void;
  fetchCompanies: () => Promise<void>;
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
  const [companies, setCompaniesState] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  const setCompanies = useCallback(async (newCompanies: Company[]) => {
      localStorage.setItem(COMPANIES_CONFIG_KEY, JSON.stringify(newCompanies));
      setCompaniesState(newCompanies);

      // If the currently selected company is no longer in the list, clear it
      if (company && !newCompanies.some(c => c.id === company.id)) {
        clearCompany();
      }
  }, [company]);


  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    let finalCompaniesList: Company[] = [];
    try {
        const storedCompaniesRaw = localStorage.getItem(COMPANIES_CONFIG_KEY);
        if (storedCompaniesRaw) {
            finalCompaniesList = JSON.parse(storedCompaniesRaw);
        } else {
            // If nothing in local storage, fetch from Agromel's Firestore
            console.log("Fetching company config from primary database (AgroMel)...");
            const { db } = getFirebaseInstances(AGROMEL_DEFAULT_CONFIG);
            const querySnapshot = await getDocs(collection(db, "companies_config"));
            if (!querySnapshot.empty) {
                finalCompaniesList = querySnapshot.docs.map(doc => doc.data() as Company);
            } else {
                // Fallback to default if Firestore is also empty
                finalCompaniesList = [AGROMEL_DEFAULT_CONFIG];
            }
            localStorage.setItem(COMPANIES_CONFIG_KEY, JSON.stringify(finalCompaniesList));
        }

        setCompaniesState(finalCompaniesList);

        const storedCompanyId = sessionStorage.getItem(SELECTED_COMPANY_ID_KEY);
        if (storedCompanyId) {
            const foundCompany = finalCompaniesList.find((c: Company) => c.id === storedCompanyId) || null;
            setCompany(foundCompany);
        } else if (finalCompaniesList.length > 0) {
            // Select the first company by default if none is selected
            setCompany(finalCompaniesList[0]);
            sessionStorage.setItem(SELECTED_COMPANY_ID_KEY, finalCompaniesList[0].id);
        }

    } catch (error) {
        console.error("Error fetching company configurations:", error);
        // Fallback to default hardcoded config on any error
        finalCompaniesList = [AGROMEL_DEFAULT_CONFIG];
        setCompaniesState(finalCompaniesList);
        setCompany(finalCompaniesList[0]);
        sessionStorage.setItem(SELECTED_COMPANY_ID_KEY, finalCompaniesList[0].id);
    } finally {
        setLoading(false);
    }
}, []);


  useEffect(() => {
    if (typeof window !== "undefined") {
      fetchCompanies();
    }
  }, [fetchCompanies]);

  const selectCompany = useCallback((companyId: string) => {
    const newCompany = companies.find(c => c.id === companyId) || null;
    setCompany(newCompany);
    if (newCompany) {
      sessionStorage.setItem(SELECTED_COMPANY_ID_KEY, companyId);
    } else {
      sessionStorage.removeItem(SELECTED_COMPANY_ID_KEY);
    }
  }, [companies]);

  const getCompanyByCuit = useCallback((cuit: string): Company | null => {
      return companies.find(c => c.cuit === cuit) ?? null;
  }, [companies]);

  const clearCompany = useCallback(() => {
    setCompany(null);
    sessionStorage.removeItem(SELECTED_COMPANY_ID_KEY);
  }, []);


  return (
    <CompanyContext.Provider value={{ company, companies, loading, selectCompany, getCompanyByCuit, clearCompany, setCompanies, fetchCompanies }}>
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
