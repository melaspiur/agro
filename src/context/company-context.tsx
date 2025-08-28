"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { collection, getDocs, doc } from "firebase/firestore";
import { initializeApp, getApps, getApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import type { Company } from "@/lib/company-config";
import { getFirebaseInstances } from "@/lib/firebase";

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
const COMPANIES_CONFIG_KEY = "companiesConfig"; // Using local storage for simplicity now

export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  const [companies, setCompaniesState] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const storedCompanies = localStorage.getItem(COMPANIES_CONFIG_KEY);
      const companiesList = storedCompanies ? JSON.parse(storedCompanies) : [];
      setCompaniesState(companiesList);
      
      const storedCompanyId = sessionStorage.getItem(SELECTED_COMPANY_ID_KEY);
      if (storedCompanyId) {
        const foundCompany = companiesList.find((c: Company) => c.id === storedCompanyId) || null;
        setCompany(foundCompany);
      }

    } catch (error) {
      console.error("Error fetching company configurations from localStorage:", error);
      setCompaniesState([]);
    } finally {
      setLoading(false);
    }
  }, []);


  useEffect(() => {
    // This check is to prevent rendering on the server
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

  const setCompanies = useCallback(async (newCompanies: Company[]) => {
      localStorage.setItem(COMPANIES_CONFIG_KEY, JSON.stringify(newCompanies));
      setCompaniesState(newCompanies);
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
