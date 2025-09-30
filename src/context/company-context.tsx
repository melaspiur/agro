
"use client";

import React, { createContext, useContext } from "react";
import type { Company } from "@/lib/company-config";
import { COMPANY_CONFIG } from "@/lib/company-config";

interface CompanyContextType {
  company: Company;
  loading: boolean;
  clearCompany: () => void;
}

const CompanyContext = createContext<CompanyContextType | null>(null);

export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  // Since we are using a single, static configuration, there's no loading state.
  // The company object is always available.
  const company = COMPANY_CONFIG;

  // The clearCompany function is no longer needed as the company is static.
  const clearCompany = () => {};

  return (
    <CompanyContext.Provider value={{ company, loading: false, clearCompany }}>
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
