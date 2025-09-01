

"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  writeBatch,
  getCountFromServer,
  setDoc,
} from "firebase/firestore";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, ServerCrash, ShieldCheck } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { CompanyFormDialog } from "@/components/company-form-dialog";
import type { Company } from "@/lib/company-config";
import { AGROMEL_DEFAULT_CONFIG, useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { useAuth } from "@/context/auth-context";
import { useRouter } from "next/navigation";
import { LoginForm } from "@/components/login-form";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";


export default function SetupPage() {
  const { toast } = useToast();
  const { user, loading: authLoading } = useAuth();
  const { company, companies, loading: companyLoading, fetchCompanies, selectCompany } = useCompany();
  const router = useRouter();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [companyToDelete, setCompanyToDelete] = useState<Company | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [securityPassword, setSecurityPassword] = useState('');
  const [securityError, setSecurityError] = useState('');
  const [adminAuthenticated, setAdminAuthenticated] = useState(false); // New state

  // Ensure main company is selected on mount
  useEffect(() => {
    selectCompany(AGROMEL_DEFAULT_CONFIG.id);
  }, [selectCompany]);


  // Security check: Only allow access if logged into the main company
  const onAdminLoginSuccess = useCallback(() => {
    setAdminAuthenticated(true);
  }, []);
  
  const handleSecurityCheck = () => {
    if (securityPassword === "Carmen1963") {
      // This is just to update the UI, the real access control is rendering the table
    } else {
      setSecurityError('La clave de seguridad es incorrecta.');
    }
  };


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
     if (!company) {
        toast({title: "Error", description: "No hay una empresa principal seleccionada.", variant: "destructive"});
        return;
    }

    try {
        const { db } = getFirebaseInstances(company);
        await deleteDoc(doc(db, "companies_config", companyToDelete.id));
        toast({
            title: "Éxito",
            description: `La empresa "${companyToDelete.name}" ha sido eliminada.`,
        });
        await fetchCompanies();
    } catch (error) {
        console.error("Error deleting company: ", error);
        toast({ title: "Error", description: "No se pudo eliminar la empresa.", variant: "destructive" });
    } finally {
        setIsAlertDialogOpen(false);
        setCompanyToDelete(null);
    }
  };

  const handleSaveCompany = async (companyData: Omit<Company, 'id'> & { id: string }) => {
    if (!company) {
        toast({title: "Error", description: "No hay una empresa principal seleccionada.", variant: "destructive"});
        return;
    }
    const { db } = getFirebaseInstances(company);
    try {
        const companyDocRef = doc(db, "companies_config", companyData.id);
        
        // If we are editing and the ID has changed
        if (selectedCompany?.id && selectedCompany.id !== companyData.id) {
            const oldDocRef = doc(db, "companies_config", selectedCompany.id);
            const batch = writeBatch(db);
            batch.delete(oldDocRef);
            batch.set(companyDocRef, companyData);
            await batch.commit();
            toast({ title: "Éxito", description: `La empresa ha sido renombrada y actualizada.` });
        } else {
            // For creating a new company or updating an existing one without changing ID
            await setDoc(companyDocRef, companyData, { merge: true });
             toast({ title: "Éxito", description: `La empresa "${companyData.name}" ha sido guardada.` });
        }

        await fetchCompanies();
    } catch (error) {
        console.error("Error saving company: ", error);
        toast({ title: "Error", description: "No se pudo guardar la empresa.", variant: "destructive" });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const seedDatabase = useCallback(async () => {
    if (seeding || !company) return;
    setSeeding(true);
    try {
      const { db } = getFirebaseInstances(company);
      const companiesCollectionRef = collection(db, "companies_config");
      const snapshot = await getCountFromServer(companiesCollectionRef);
  
      if (snapshot.data().count === 0) {
        const agromelDocRef = doc(db, "companies_config", AGROMEL_DEFAULT_CONFIG.id);
        await setDoc(agromelDocRef, AGROMEL_DEFAULT_CONFIG);
        toast({
          title: "Éxito",
          description: "La configuración inicial de la empresa principal ha sido creada.",
        });
        await fetchCompanies();
      }
    } catch (error: any) {
      console.error("Error seeding database: ", error);
      toast({
        title: "Error de Carga Inicial",
        description: `No se pudo crear la configuración inicial. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setSeeding(false);
    }
  }, [seeding, fetchCompanies, toast, company]);

  useEffect(() => {
    if (!companyLoading && !companies.length) {
        seedDatabase();
    }
  }, [companyLoading, companies, seedDatabase]);


  const existingCompanyIds = companies.map(c => c.id);

  if (authLoading || companyLoading || !company) {
    return <Loader />;
  }
  
   const renderContent = () => {
      if (!user) {
        return <LoginForm onLoginSuccess={onAdminLoginSuccess} />;
      }
      
      // If user is authenticated, check for security password
      if (securityPassword !== "Carmen1963") {
         return (
          <Card>
            <CardHeader className="items-center text-center">
              <ShieldCheck className="h-16 w-16 text-primary" />
              <CardTitle className="text-2xl">Verificación de Seguridad</CardTitle>
              <CardDescription>Ingrese la clave de seguridad para continuar.</CardDescription>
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
                Verificar
              </Button>
            </CardFooter>
          </Card>
        );
      }
      
      // If user is authenticated and password is correct, show the CRUD table
      return (
         <>
         <div className="flex items-center justify-between">
            <div>
            <h1 className="text-3xl font-bold tracking-tight">Configurar Programa</h1>
            <p className="text-muted-foreground">Gestiona las empresas que pueden usar la aplicación.</p>
            </div>
            <div className="flex gap-2">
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
                        <p className="text-muted-foreground">La base de datos parece estar vacía.</p>
                        <Button onClick={seedDatabase} loading={seeding}>Crear Configuración Inicial</Button>
                    </div>
                    </TableCell>
                </TableRow>
                )}
            </TableBody>
            </Table>
        </div>
        </>
      )
  }

  return (
    <div className="flex flex-1 flex-col gap-4 p-4 md:gap-8 md:p-8">
      {renderContent()}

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
    </div>
  );
}

