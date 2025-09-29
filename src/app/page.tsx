
"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Loader from '@/components/loader';

export default function HomePage() {
  const router = useRouter();

  useEffect(() => {
    // Immediately redirect to the login page
    router.replace('/login');
  }, [router]);

  // Show a loader while redirecting
  return <Loader />;
}
