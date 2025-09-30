
"use client";

import { LoginForm } from "@/components/login-form";
import { Logo } from "@/components/logo";
import { useCompany } from '@/context/company-context';

export default function LoginPage() {
  const { company } = useCompany();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-muted/40">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo companyName={company?.name} />
        </div>
        <LoginForm key={company?.cuit} />
      </div>
    </div>
  );
}

