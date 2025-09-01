
"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCompany } from '@/context/company-context';
import { LoginForm } from "@/components/login-form";
import { Logo } from "@/components/logo";
import Loader from '@/components/loader';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';

export default function LoginPage() {
  const { company, loading: companyLoading, clearCompany } = useCompany();
  const router = useRouter();

  useEffect(() => {
    if (!companyLoading && !company) {
      router.replace('/');
    }
  }, [company, companyLoading, router]);

  const handleReturnToSelection = () => {
      clearCompany();
      router.push('/');
  }

  if (companyLoading || !company) {
    return <Loader />;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-muted/40">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo companyName={company?.name} />
        </div>
        <LoginForm />
        <div className="mt-6 text-center">
             <Button variant="ghost" onClick={handleReturnToSelection}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Seleccionar otra empresa
            </Button>
        </div>
      </div>
    </div>
  );
}
