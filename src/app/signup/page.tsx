
"use client";

import { SignupForm } from "@/components/signup-form";
import { Logo } from "@/components/logo";
import { useCompany } from "@/context/company-context";
import Loader from "@/components/loader";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

export default function SignupPage() {
  const { company, loading } = useCompany();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !company) {
      router.replace('/');
    }
  }, [loading, company, router]);

  if (loading || !company) {
    return <Loader />
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-muted/40">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Logo companyName={company?.name} />
        </div>
        <SignupForm />
      </div>
    </div>
  );
}
