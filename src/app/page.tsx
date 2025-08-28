"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCompany } from '@/context/company-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Logo } from '@/components/logo';
import { Cog } from 'lucide-react';
import Image from 'next/image';

export default function SelectCompanyPage() {
  const { selectCompany, getCompanyByCuit, loading, companies } = useCompany();
  const router = useRouter();
  const [cuit, setCuit] = useState('');
  const { toast } = useToast();

  useEffect(() => {
    if (!loading && companies.length === 0) {
      router.replace('/setup');
    }
  }, [loading, companies, router]);

  const handleCompanySelect = () => {
    if (!cuit) {
        toast({ title: 'Error', description: 'Por favor, ingrese un CUIT.', variant: 'destructive' });
        return;
    }
    const company = getCompanyByCuit(cuit);
    if (company) {
      selectCompany(company.id);
      router.push('/login');
    } else {
      toast({ title: 'Empresa no encontrada', description: 'El CUIT ingresado no corresponde a una empresa configurada.', variant: 'destructive' });
    }
  };

  if (loading || companies.length === 0) {
    return null; // Or a global loader
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
        <Image
            src="https://picsum.photos/1200/800"
            alt="Entrada de un campo"
            layout="fill"
            objectFit="cover"
            className="z-0 opacity-20"
            data-ai-hint="country gate"
        />
        <div className="absolute top-4 right-4 z-10">
            <Button variant="outline" size="icon" onClick={() => router.push('/setup')}>
                <Cog className="h-5 w-5" />
            </Button>
        </div>
      <div className="z-10 w-full max-w-md">
        <div className="mb-8 flex justify-center">
            <Logo />
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Seleccionar Empresa</CardTitle>
            <CardDescription>Ingrese el CUIT de la empresa para continuar.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
               <Label htmlFor="cuit">CUIT de la Empresa</Label>
               <Input 
                id="cuit"
                placeholder="Ej: 30708090105"
                value={cuit}
                onChange={(e) => setCuit(e.target.value.replace(/[^0-9]/g, ''))}
                maxLength={11}
                onKeyDown={(e) => { if (e.key === 'Enter') handleCompanySelect()}}
               />
            </div>
          </CardContent>
           <CardFooter>
            <Button onClick={handleCompanySelect} className="w-full">
                Ingresar
            </Button>
          </CardFooter>
        </Card>
      </div>
    </div>
  );
}
