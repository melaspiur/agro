
"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import type { Company } from "@/lib/company-config";
import { COMPANY_CATALOG_CONFIG } from "@/lib/company-config";

interface CompanyContextType {
  company: Company | null;
  loading: boolean;
}

const CompanyContext = createContext<CompanyContextType | null>(null);

export const CompanyProvider = ({ children }: { children: React.ReactNode }) => {
  // Directly use the single company configuration
  const [company] = useState<Company | null>(COMPANY_CATALOG_CONFIG);
  const [loading, setLoading] = useState(false); // No longer fetching, so no loading state needed

  return (
    <CompanyContext.Provider value={{ company, loading }}>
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
