"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { companies as defaultCompanies, Company } from "@/lib/company-config";

interface CompanyContextType {
  company: Company | null;
  companies: Company[];
  loading: boolean;
  selectCompany: (companyId: string) => void;
  getCompanyByCuit: (cuit: string) => Company | null;
  clearCompany: () => void;
  setCompanies: (companies: Company[]) => void;
}

const CompanyContext = createContext<CompanyContextType | null>(null);

const COMPANY_LIST_STORAGE_KEY = "companyList";
const SELECTED_COMPANY_ID_KEY = "selectedCompanyId";

export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  const [companies, setCompaniesState] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const storedCompanies = localStorage.getItem(COMPANY_LIST_STORAGE_KEY);
      const activeCompanies = storedCompanies ? JSON.parse(storedCompanies) : defaultCompanies;
      setCompaniesState(activeCompanies);

      const storedCompanyId = localStorage.getItem(SELECTED_COMPANY_ID_KEY);
      if (storedCompanyId) {
        const foundCompany = activeCompanies.find((c: Company) => c.id === storedCompanyId) || null;
        setCompany(foundCompany);
      }
    } catch (error) {
      console.error("Could not access localStorage:", error);
      setCompaniesState(defaultCompanies);
    } finally {
      setLoading(false);
    }
  }, []);

  const selectCompany = useCallback((companyId: string) => {
    const newCompany = companies.find(c => c.id === companyId) || null;
    setCompany(newCompany);
    if (newCompany) {
      localStorage.setItem(SELECTED_COMPANY_ID_KEY, companyId);
    } else {
      localStorage.removeItem(SELECTED_COMPANY_ID_KEY);
    }
  }, [companies]);

  const getCompanyByCuit = useCallback((cuit: string): Company | null => {
      return companies.find(c => c.config.authDomain.startsWith(cuit.substring(0,5))) ?? null;
      // This is a dummy implementation. A real one would look up the company by CUIT.
      // For now, let's just find the first one that matches part of the auth domain as a placeholder.
      // A more robust way will be needed. For this demo, let's find the first company in the list if the CUIT is 'correct'.
      const hardcodedCuits: {[key: string]: string} = {
          '30708090105': 'agromel',
      }
      const companyId = hardcodedCuits[cuit];
      return companies.find(c => c.id === companyId) || null;

  }, [companies]);

  const clearCompany = useCallback(() => {
    setCompany(null);
    localStorage.removeItem(SELECTED_COMPANY_ID_KEY);
  }, []);

  const setCompanies = useCallback((newCompanies: Company[]) => {
      setCompaniesState(newCompanies);
      localStorage.setItem(COMPANY_LIST_STORAGE_KEY, JSON.stringify(newCompanies));
  }, []);

  return (
    <CompanyContext.Provider value={{ company, companies, loading, selectCompany, getCompanyByCuit, clearCompany, setCompanies }}>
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
