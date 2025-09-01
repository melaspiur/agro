
"use client";

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useCompany } from '@/context/company-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Logo } from '@/components/logo';
import Image from 'next/image';
import Loader from '@/components/loader';
import { Settings } from 'lucide-react';


export default function SelectCompanyPage() {
  const { getCompanyByCuit, loading, selectCompany, companies } = useCompany();
  const router = useRouter();
  const [cuit, setCuit] = useState('');
  const { toast } = useToast();
  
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

  const handleAdminLoginClick = () => {
    const adminCompany = companies.find(c => c.cuit === '20165475535');
    if(adminCompany) {
      selectCompany(adminCompany.id);
      router.push('/setup');
    } else {
      // This is a fallback for the very first run if the catalog hasn't been seeded yet
      toast({ title: 'Info', description: 'Iniciando sesión como administrador principal.', variant: 'default' });
      selectCompany("agromel"); // Select by ID as a fallback
      router.push('/setup');
    }
  }

  if (loading) {
    return <Loader />;
  }
  
  const renderContent = () => {
      return (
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
                placeholder="Ej: 20165475535"
                value={cuit}
                onChange={(e) => setCuit(e.target.value.replace(/[^0-9]/g, ''))}
                maxLength={11}
                onKeyDown={(e) => { if (e.key === 'Enter') handleCompanySelect() }}
              />
            </div>
          </CardContent>
          <CardFooter>
            <Button onClick={handleCompanySelect} className="w-full" disabled={loading}>
              Ingresar
            </Button>
          </CardFooter>
        </Card>
      );
  }


  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
        <Button 
            variant="ghost" 
            size="icon" 
            className="absolute top-4 right-4 z-20"
            onClick={handleAdminLoginClick}
            disabled={loading}
        >
            <Settings className="h-6 w-6" />
        </Button>

        <Image
            src="https://picsum.photos/1200/800"
            alt="Entrada de un campo"
            layout="fill"
            objectFit="cover"
            className="z-0 opacity-20"
            data-ai-hint="country gate"
        />
      <div className="z-10 w-full max-w-md">
        <div className="mb-8 flex justify-center">
            <Logo />
        </div>
        {renderContent()}
      </div>
    </div>
  );
}
