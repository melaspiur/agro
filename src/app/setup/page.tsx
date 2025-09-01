
"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, ServerCrash, RefreshCcw, KeyRound } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { CompanyFormDialog } from "@/components/company-form-dialog";
import type { Company } from "@/lib/company-config";
import { COMPANY_CATALOG_CONFIG } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";


const AGROMEL_DEFAULT_CONFIG: Company = {
    id: 'agromel',
    name: 'AgroMel',
    cuit: '20165475535',
    config: {
        projectId: "adminlite-9j4ln",
        appId: "1:778114961391:web:1acc2363424c757019f01a",
        storageBucket: "adminlite-9j4ln.appspot.com",
        apiKey: "AIzaSyDx-xHsenvXbNrZIFShKuTzeisHh3sq8DI",
        authDomain: "adminlite-9j4ln.firebaseapp.com",
        messagingSenderId: "778114961391"
    },
};

const SECURITY_PASSWORD = "Carmen1963";

export default function SetupPage() {
  const { toast } = useToast();
  const router = useRouter();

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState(false);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [companyToDelete, setCompanyToDelete] = useState<Company | null>(null);
  const [isResetting, setIsResetting] = useState(false);


  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const { db } = getFirebaseInstances(COMPANY_CATALOG_CONFIG);
      const configCollectionRef = collection(db, "companies_config");
      const querySnapshot = await getDocs(configCollectionRef);
      
      if (querySnapshot.empty) {
        toast({ title: "Inicializando...", description: "No se encontró configuración. Creando registro principal..." });
        await setDoc(doc(db, "companies_config", AGROMEL_DEFAULT_CONFIG.id), AGROMEL_DEFAULT_CONFIG);
        setCompanies([AGROMEL_DEFAULT_CONFIG]);
      } else {
        setCompanies(querySnapshot.docs.map(d => d.data() as Company));
      }

    } catch (error: any) {
      console.error("Error fetching or seeding company data:", error);
      toast({ title: "Error Crítico", description: `No se pudo conectar a la base de datos de configuración. ${error.message}`, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [toast]);
  
  useEffect(() => {
    if (isAuthenticated) {
        fetchData();
    } else {
        setLoading(false);
    }
  }, [isAuthenticated, fetchData]);

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password === SECURITY_PASSWORD) {
        setIsAuthenticated(true);
        setAuthError(false);
    } else {
        setAuthError(true);
    }
  };

  const handleResetConfig = async () => {
    setIsResetting(true);
    try {
        const { db } = getFirebaseInstances(COMPANY_CATALOG_CONFIG);
        const configCollectionRef = collection(db, "companies_config");
        const querySnapshot = await getDocs(configCollectionRef);
        
        const batch = writeBatch(db);
        querySnapshot.docs.forEach(d => batch.delete(d.ref));
        await batch.commit();

        toast({ title: "Configuración Borrada", description: "Se han eliminado todas las empresas. Recargando..." });

        await fetchData();

    } catch (error) {
        console.error("Error resetting config:", error);
        toast({ title: "Error", description: "No se pudo reiniciar la configuración.", variant: "destructive" });
    } finally {
        setIsResetting(false);
        setIsResetDialogOpen(false);
    }
  }


  const handleAddCompany = () => {
    setSelectedCompany(null);
    setIsDialogOpen(true);
  };

  const handleEditCompany = (companyToEdit: Company) => {
    setSelectedCompany(companyToEdit);
    setIsDialogOpen(true);
  };

  const openDeleteConfirm = (companyToConfirm: Company) => {
    setCompanyToDelete(companyToConfirm);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteCompany = async () => {
    if (!companyToDelete || !companyToDelete.id) return;
    try {
        const { db } = getFirebaseInstances(COMPANY_CATALOG_CONFIG);
        await deleteDoc(doc(db, "companies_config", companyToDelete.id));
        toast({ title: "Éxito", description: `La empresa "${companyToDelete.name}" ha sido eliminada.` });
        await fetchData();
    } catch (error) {
        console.error("Error deleting company:", error);
        toast({ title: "Error", description: "No se pudo eliminar la empresa.", variant: "destructive" });
    } finally {
        setIsAlertDialogOpen(false);
        setCompanyToDelete(null);
    }
  };

  const handleSaveCompany = async (companyData: Omit<Company, 'id'> & { id: string }) => {
    const { db } = getFirebaseInstances(COMPANY_CATALOG_CONFIG);
    try {
        const companyDocRef = doc(db, "companies_config", companyData.id);
        await setDoc(companyDocRef, companyData, { merge: true });
        toast({ title: "Éxito", description: `La empresa "${companyData.name}" ha sido guardada.` });
        await fetchData();
    } catch (error) {
        console.error("Error saving company:", error);
        toast({ title: "Error", description: "No se pudo guardar la empresa.", variant: "destructive" });
    } finally {
        setIsDialogOpen(false);
    }
  };

  const existingCompanyIds = companies.map(c => c.id);

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
        <Card className="w-full max-w-sm">
            <form onSubmit={handlePasswordSubmit}>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <KeyRound className="h-5 w-5" />
                        Acceso a Configuración
                    </CardTitle>
                    <CardDescription>
                       Ingrese la clave de seguridad para continuar.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                     <Label htmlFor="security-password">Clave de Seguridad</Label>
                    <Input 
                        id="security-password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                    />
                    {authError && <p className="text-sm text-destructive">Clave incorrecta.</p>}
                </CardContent>
                <CardFooter className="flex-col gap-4">
                    <Button type="submit" className="w-full">
                        Acceder
                    </Button>
                     <Button type="button" variant="ghost" onClick={() => router.push('/')}>
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Volver al Portal
                    </Button>
                </CardFooter>
            </form>
        </Card>
      </div>
    );
  }

  if (loading) {
      return <Loader />;
  }
  
  return (
    <div className="flex flex-1 flex-col gap-4 p-4 md:gap-8 md:p-8">
       <div className="flex items-center justify-between">
            <div>
            <h1 className="text-3xl font-bold tracking-tight">Configurar Empresas</h1>
            <p className="text-muted-foreground">Gestiona las empresas que pueden usar la aplicación.</p>
            </div>
            <div className="flex gap-2">
            <Button onClick={() => router.push('/')}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Volver al Portal
            </Button>
           <Button onClick={() => setIsResetDialogOpen(true)} variant="destructive" loading={isResetting}>
                <RefreshCcw className="mr-2 h-4 w-4" />
                Reiniciar Configuración
          </Button>
          <Button onClick={handleAddCompany}>
            <PlusCircle className="mr-2 h-4 w-4" />
            Agregar Empresa
          </Button>
        </div>
      </div>
      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>CUIT</TableHead>
              <TableHead>ID</TableHead>
              <TableHead><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {companies.length > 0 ? (
              companies.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell>{c.cuit}</TableCell>
                  <TableCell>{c.id}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditCompany(c)}>Editar</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(c)} className="text-destructive focus:text-destructive" disabled={c.id === 'agromel'}>
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={4} className="text-center h-48">
                  <div className="flex flex-col items-center gap-4">
                    <ServerCrash className="w-16 h-16 text-muted-foreground" />
                    <h3 className="text-lg font-semibold">No se encontraron empresas</h3>
                    <p className="text-muted-foreground">La base de datos parece estar vacía. Intente reiniciar la configuración.</p>
                  </div>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      
      <CompanyFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveCompany}
        company={selectedCompany}
        existingIds={existingCompanyIds}
      />
      
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente la empresa "{companyToDelete?.name}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteCompany} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Reiniciar toda la Configuración?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se borrarán TODAS las empresas de la configuración y se creará una nueva por defecto con los datos de "AgroMel". Esto no afecta los datos de las bases de datos de cada empresa, solo la lista de acceso.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleResetConfig} className="bg-destructive hover:bg-destructive/90">
              Sí, reiniciar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
