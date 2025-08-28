"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { collection, getDocs } from "firebase/firestore";
import { getFirebaseInstances, db } from "@/lib/firebase";
import type { Company } from "@/lib/company-config";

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

export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  const [companies, setCompaniesState] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    try {
      // We need a bootstrap connection to fetch the company list.
      // We'll use the first company's config from the old static file as a fallback,
      // but ideally, this bootstrap config should be handled securely.
      const { db: firestore } = getFirebaseInstances("agromel"); // Bootstrap with a known company
      const companiesCollection = collection(firestore, "companies_config");
      const companiesSnapshot = await getDocs(companiesCollection);
      const companiesList = companiesSnapshot.docs.map(doc => doc.data() as Company);
      setCompaniesState(companiesList);
      
      const storedCompanyId = sessionStorage.getItem(SELECTED_COMPANY_ID_KEY);
      if (storedCompanyId) {
        const foundCompany = companiesList.find(c => c.id === storedCompanyId) || null;
        setCompany(foundCompany);
      }

    } catch (error) {
      console.error("Error fetching company configurations from Firestore:", error);
      // Fallback to an empty array if Firestore is not accessible
      setCompaniesState([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCompanies();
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
      // This function is now handled by the setup page which writes to firestore
      // We just update the local state and trigger a re-fetch to be sure.
      setCompaniesState(newCompanies);
      await fetchCompanies();
  }, [fetchCompanies]);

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
