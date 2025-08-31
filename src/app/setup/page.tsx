
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, addDoc, updateDoc, deleteDoc, doc, writeBatch, getCountFromServer } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, ServerCrash, KeyRound } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useRouter } from "next/navigation";
import { useCompany } from "@/context/company-context";
import { CompanyFormDialog, CompanyFormData } from "@/components/company-form-dialog";
import { AGROMEL_DEFAULT_CONFIG } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { useAuth } from "@/context/auth-context";
import { LoginForm } from "@/components/login-form";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const SETUP_SECRET = "Carmen1963";

export default function SetupPage() {
  const { user, loading: authLoading } = useAuth();
  const { companies, loading: contextLoading, fetchCompanies, selectCompany } = useCompany();
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<CompanyFormData | null>(null);
  const [companyToDelete, setCompanyToDelete] = useState<CompanyFormData | null>(null);
  const { toast } = useToast();

  const [isAuthorized, setIsAuthorized] = useState(false);
  const [secret, setSecret] = useState('');
  const [authError, setAuthError] = useState('');

  // This ensures the main company context is selected for auth operations
  useEffect(() => {
    selectCompany('agromel');
  }, [selectCompany]);
  
  const seedDatabase = useCallback(async () => {
    setSeeding(true);
    try {
        const { db } = getFirebaseInstances(AGROMEL_DEFAULT_CONFIG);
        const companiesCollection = collection(db, "companies_config");
        const snapshot = await getCountFromServer(companiesCollection);

        if (snapshot.data().count === 0) {
            const batch = writeBatch(db);
            const docRef = doc(companiesCollection, AGROMEL_DEFAULT_CONFIG.id);
            batch.set(docRef, AGROMEL_DEFAULT_CONFIG);
            await batch.commit();
            toast({
                title: "Éxito",
                description: "La empresa principal ha sido cargada.",
            });
            await fetchCompanies();
        }
    } catch (error) {
        console.error("Error seeding database:", error);
        toast({ title: "Error al Inicializar", description: "No se pudo cargar la configuración inicial.", variant: "destructive" });
    } finally {
        setSeeding(false);
    }
  }, [fetchCompanies, toast]);

  useEffect(() => {
    if (!contextLoading && companies.length === 0) {
        seedDatabase();
    }
  }, [contextLoading, companies, seedDatabase]);

  const handleAddCompany = () => {
    setSelectedCompany(null);
    setIsDialogOpen(true);
  };

  const handleEditCompany = (company: CompanyFormData) => {
    setSelectedCompany(company);
    setIsDialogOpen(true);
  };

  const openDeleteConfirm = (company: CompanyFormData) => {
    setCompanyToDelete(company);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteCompany = async () => {
    if (!companyToDelete || !companyToDelete.id) return;
     if (companyToDelete.id === 'agromel') {
        toast({ title: "Error", description: "No se puede eliminar la empresa principal.", variant: "destructive" });
        setIsAlertDialogOpen(false);
        return;
    }
    try {
        const { db } = getFirebaseInstances(AGROMEL_DEFAULT_CONFIG);
        await deleteDoc(doc(db, "companies_config", companyToDelete.id));
        toast({ title: "Éxito", description: `La empresa "${companyToDelete.name}" ha sido eliminada.` });
        await fetchCompanies();
    } catch (error) {
        toast({ title: "Error", description: "No se pudo eliminar la empresa.", variant: "destructive" });
    } finally {
        setIsAlertDialogOpen(false);
        setCompanyToDelete(null);
    }
  };

  const handleSaveCompany = async (companyData: Omit<CompanyFormData, 'isNew'>) => {
    try {
        const { db } = getFirebaseInstances(AGROMEL_DEFAULT_CONFIG);
        
        if (selectedCompany && selectedCompany.id) { // Editing
            const docRef = doc(db, "companies_config", selectedCompany.id);
            await updateDoc(docRef, companyData);
            toast({ title: "Éxito", description: `La empresa "${companyData.name}" ha sido actualizada.` });
        } else { // Creating
            const docRef = doc(collection(db, "companies_config"), companyData.id);
            await writeBatch(db).set(docRef, companyData).commit();
            toast({ title: "Éxito", description: `La empresa "${companyData.name}" ha sido creada.` });
        }
        await fetchCompanies();
    } catch (error) {
        toast({ title: "Error", description: "No se pudo guardar la empresa.", variant: "destructive" });
    } finally {
        setIsDialogOpen(false);
    }
  };

  const handleSecretSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (secret === SETUP_SECRET) {
          setIsAuthorized(true);
          setAuthError('');
      } else {
          setAuthError('Código de seguridad incorrecto.');
      }
  };
  
  const existingCompanyIds = companies.map(c => c.id);

  if (authLoading || contextLoading) {
    return <Loader />;
  }

  // Step 1: If user is not authenticated for the main company, show login form
  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-muted/40">
        <div className="w-full max-w-sm">
          <LoginForm />
        </div>
      </div>
    );
  }

  // Step 2: If user is logged in, but not yet authorized, show secret code form
  if (!isAuthorized) {
       return (
            <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-muted/40">
                <Card className="w-full max-w-sm">
                    <form onSubmit={handleSecretSubmit}>
                        <CardHeader>
                            <CardTitle>Verificación de Seguridad</CardTitle>
                            <CardDescription>Ingrese el código de seguridad para continuar.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                             <div className="space-y-2">
                                <Label htmlFor="secret-code">Código de Seguridad</Label>
                                <Input 
                                    id="secret-code"
                                    type="password"
                                    value={secret}
                                    onChange={(e) => setSecret(e.target.value)}
                                />
                             </div>
                             {authError && <p className="text-sm text-destructive">{authError}</p>}
                        </CardContent>
                        <CardFooter>
                            <Button type="submit" className="w-full">
                                <KeyRound className="mr-2 h-4 w-4" />
                                Autorizar
                            </Button>
                        </CardFooter>
                    </form>
                </Card>
            </div>
       )
  }

  // Step 3: User is authenticated and authorized, show the setup page
  return (
    <div className="container mx-auto p-4 md:p-8">
       <div className="flex items-center gap-4 mb-8">
            <h1 className="text-3xl font-bold tracking-tight">Configurar Programa</h1>
       </div>
       <div className="flex items-center justify-between mb-4">
            <p className="text-muted-foreground">Gestiona las empresas habilitadas en el sistema.</p>
            <Button onClick={handleAddCompany}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Empresa
            </Button>
        </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Nombre</TableHead>
              <TableHead>ID</TableHead>
              <TableHead>CUIT</TableHead>
              <TableHead><span className="sr-only">Acciones</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {companies.length > 0 ? (
                companies.map((company) => (
                <TableRow key={company.id}>
                  <TableCell className="font-medium">{company.name}</TableCell>
                  <TableCell>{company.id}</TableCell>
                  <TableCell>{company.cuit}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditCompany(company)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(company)} className="text-destructive focus:text-destructive" disabled={company.id === 'agromel'}>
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
                            <Button onClick={seedDatabase} loading={seeding}>
                                Cargar Configuración Inicial
                            </Button>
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
    </div>
  );
}
