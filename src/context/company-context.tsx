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
const BOOTSTRAP_COMPANY_ID = "agromel"; // Use a consistent bootstrap identifier

export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  const [companies, setCompaniesState] = useState<Company[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    try {
      // Find bootstrap config from a static source first. This should ideally be minimal and secure.
      // NOTE: This part is a temporary solution. In a production app, the bootstrap config
      // should be handled via environment variables or a secure discovery service.
      // We will assume "agromel" is a known, hardcoded bootstrap config for now.
      const bootstrapConfig = {
          id: "agromel",
          name: "AgroMel",
          cuit: "20123456789", // Example CUIT
          config: {
              // This should be the actual config for your MAIN management project
              // In a real scenario, these would come from environment variables
              apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY_AGROMEL!,
              authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN_AGROMEL!,
              projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID_AGROMEL!,
              storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET_AGROMEL!,
              messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID_AGROMEL!,
              appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID_AGROMEL!,
          }
      };
      
      const { db: firestore } = getFirebaseInstances(bootstrapConfig);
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