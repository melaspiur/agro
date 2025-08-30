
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
    try {
      const storedCompaniesRaw = localStorage.getItem(COMPANIES_CONFIG_KEY);
      let companiesList: Company[] = storedCompaniesRaw ? JSON.parse(storedCompaniesRaw) : [];

      if (companiesList.length === 0) {
        // If no companies in localStorage, create the default companies
        const defaultCompanies: Company[] = [
          {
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
          },
          {
            id: 'agroejemplo',
            name: 'Agro Ejemplo',
            cuit: '20222222223',
            config: {
              apiKey: "AIzaSyDRQ2OaWkj4zR3frf-MB5Xe044R5UXVnMU",
              authDomain: "baseagro-9b1c9.firebaseapp.com",
              projectId: "baseagro-9b1c9",
              storageBucket: "baseagro-9b1c9.firebasestorage.app",
              messagingSenderId: "985801789065",
              appId: "1:985801789065:web:7c0c12f3a7934942b8c058"
            },
          }
        ];
        companiesList = defaultCompanies;
        // Persist the default companies to localStorage
        localStorage.setItem(COMPANIES_CONFIG_KEY, JSON.stringify(companiesList));
      }
      
      setCompaniesState(companiesList);
      
      const storedCompanyId = sessionStorage.getItem(SELECTED_COMPANY_ID_KEY);
      if (storedCompanyId) {
        const foundCompany = companiesList.find((c: Company) => c.id === storedCompanyId) || null;
        setCompany(foundCompany);
      } else if (companiesList.length > 0) {
        // If no company is selected, select the first one by default
        setCompany(companiesList[0]);
        sessionStorage.setItem(SELECTED_COMPANY_ID_KEY, companiesList[0].id);
      }


    } catch (error) {
      console.error("Error fetching company configurations from localStorage:", error);
      setCompaniesState([]);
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
