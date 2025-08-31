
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

  const handleGoToSetup = () => {
    // We must select the main company before redirecting to setup
    const mainCompany = companies.find(c => c.id === 'agromel');
    if (mainCompany) {
      selectCompany(mainCompany.id);
      router.push('/setup');
    } else {
      toast({ title: 'Error', description: 'No se encontró la configuración de la empresa principal.', variant: 'destructive'});
    }
  };

  if (loading) {
    return <Loader />;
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
        <div className="absolute top-4 right-4 z-20">
            <Button variant="outline" onClick={handleGoToSetup} loading={loading}>
                <Settings className="mr-2 h-4 w-4" />
                Configurar Programa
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
                placeholder="Ej: 20165475535"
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
