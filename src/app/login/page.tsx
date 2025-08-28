"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCompany } from '@/context/company-context';
import { LoginForm } from "@/components/login-form";
import { Logo } from "@/components/logo";
import Loader from '@/components/loader';

export default function LoginPage() {
  const { company, loading: companyLoading } = useCompany();
  const router = useRouter();

  useEffect(() => {
    if (!companyLoading && !company) {
      router.replace('/');
    }
  }, [company, companyLoading, router]);

  if (companyLoading || !company) {
    return <Loader />;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <LoginForm />
      </div>
    </div>
  );
}
