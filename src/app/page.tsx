"use client";

import { useRouter } from 'next/navigation';
import { useCompany } from '@/context/company-context';
import { companies } from '@/lib/company-config';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Building } from 'lucide-react';
import { Logo } from '@/components/logo';

export default function SelectCompanyPage() {
  const { selectCompany } = useCompany();
  const router = useRouter();

  const handleCompanySelect = (companyId: string) => {
    selectCompany(companyId);
    router.push('/dashboard');
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 flex justify-center">
            <Logo />
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Seleccionar Empresa</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {companies.map((company) => (
                <button
                  key={company.id}
                  onClick={() => handleCompanySelect(company.id)}
                  className="flex w-full items-center gap-4 rounded-lg border p-4 text-left transition-all hover:bg-accent"
                >
                  <div className="rounded-lg bg-primary p-3">
                    <Building className="h-6 w-6 text-primary-foreground" />
                  </div>
                  <div className="flex-1">
                    <p className="font-semibold">{company.name}</p>
                    <p className="text-sm text-muted-foreground">ID: {company.id}</p>
                  </div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
