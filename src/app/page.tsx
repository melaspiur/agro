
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
import { Settings, CheckCircle, ShieldCheck } from 'lucide-react';
import { LoginForm } from '@/components/login-form';


export default function SelectCompanyPage() {
  const { getCompanyByCuit, loading, selectCompany, companies } = useCompany();
  const router = useRouter();
  const [cuit, setCuit] = useState('');
  const { toast } = useToast();
  const [adminLogin, setAdminLogin] = useState(false);
  const [adminAuthenticated, setAdminAuthenticated] = useState(false);
  const [securityPassword, setSecurityPassword] = useState('');
  const [securityError, setSecurityError] = useState('');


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
      setAdminLogin(true);
    } else {
      toast({ title: 'Error', description: 'No se encontró la configuración de la empresa principal.', variant: 'destructive' });
    }
  }

  const onAdminLoginSuccess = () => {
    setAdminAuthenticated(true);
  }
  
  const handleSecurityCheck = () => {
    if (securityPassword === "Carmen1963") {
      router.push('/setup');
    } else {
      setSecurityError('La clave de seguridad es incorrecta.');
    }
  };


  if (loading) {
    return <Loader />;
  }
  
  const renderContent = () => {
    if (adminLogin) {
      if (!adminAuthenticated) {
        return (
           <>
            <LoginForm onLoginSuccess={onAdminLoginSuccess} />
            <div className="mt-6 text-center">
              <Button variant="ghost" onClick={() => setAdminLogin(false)}>
                  Volver a la selección de empresa
              </Button>
            </div>
           </>
        );
      } else {
        return (
          <Card>
            <CardHeader className="items-center text-center">
              <ShieldCheck className="h-16 w-16 text-primary" />
              <CardTitle className="text-2xl">Verificación de Seguridad</CardTitle>
              <CardDescription>Ingrese la clave de super seguridad para continuar.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                <Label htmlFor="security-password">Clave de Seguridad</Label>
                <Input
                  id="security-password"
                  type="password"
                  value={securityPassword}
                  onChange={(e) => {
                    setSecurityPassword(e.target.value);
                    setSecurityError('');
                  }}
                   onKeyDown={(e) => { if (e.key === 'Enter') handleSecurityCheck()}}
                />
                {securityError && <p className="text-sm text-destructive">{securityError}</p>}
              </div>
            </CardContent>
            <CardFooter>
              <Button onClick={handleSecurityCheck} className="w-full">
                Acceder a Configuración
              </Button>
            </CardFooter>
          </Card>
        );
      }
    } else {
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
