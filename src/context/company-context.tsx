"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { companies, Company } from "@/lib/company-config";

interface CompanyContextType {
  company: Company | null;
  loading: boolean;
  selectCompany: (companyId: string) => void;
  clearCompany: () => void;
}

const CompanyContext = createContext<CompanyContextType | null>(null);

const COMPANY_STORAGE_KEY = "selectedCompanyId";

export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      const storedCompanyId = localStorage.getItem(COMPANY_STORAGE_KEY);
      if (storedCompanyId) {
        const foundCompany = companies.find(c => c.id === storedCompanyId) || null;
        setCompany(foundCompany);
      }
    } catch (error) {
        console.error("Could not access localStorage:", error);
    } finally {
        setLoading(false);
    }
  }, []);

  const selectCompany = useCallback((companyId: string) => {
    const newCompany = companies.find(c => c.id === companyId) || null;
    setCompany(newCompany);
    if (newCompany) {
      localStorage.setItem(COMPANY_STORAGE_KEY, companyId);
    } else {
      localStorage.removeItem(COMPANY_STORAGE_KEY);
    }
  }, []);

  const clearCompany = useCallback(() => {
    setCompany(null);
    localStorage.removeItem(COMPANY_STORAGE_KEY);
  }, []);

  return (
    <CompanyContext.Provider value={{ company, loading, selectCompany, clearCompany }}>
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
