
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
} from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown } from "lucide-react";
import { AccountFormDialog, Account } from "@/components/account-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { initialAccounts } from "@/lib/seed-data";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useCompany } from "@/context/company-context";


export default function PlanDeCuentasPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [accountToDelete, setAccountToDelete] = useState<Account | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchAccounts = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const accountsCollection = collection(db, "accounts");
      const accountsSnapshot = await getDocs(accountsCollection);
      const accountsList = accountsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Account));
      setAccounts(accountsList);
    } catch (error: any) {
      console.error("Error fetching accounts: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las cuentas. Es posible que necesites ajustar las reglas de seguridad de Firestore. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);
  
  const seedDatabase = useCallback(async () => {
    if (seeding || !company) return;
    const { db } = getFirebaseInstances(company);
    setSeeding(true);
  
    try {
      const accountsCollection = collection(db, "accounts");
      const snapshot = await getCountFromServer(accountsCollection);
  
      if (snapshot.data().count === 0) {
        const batch = writeBatch(db);
        initialAccounts.forEach((account) => {
          const docRef = doc(collection(db, "accounts"));
          batch.set(docRef, account);
        });
        await batch.commit();
        toast({
          title: "Éxito",
          description: "El plan de cuentas inicial ha sido cargado.",
        });
        await fetchAccounts(); // Re-fetch after seeding
      }
    } catch (error: any) {
      console.error("Error seeding database: ", error);
      toast({
        title: "Error de Carga Inicial",
        description: `No se pudo cargar el plan de cuentas inicial. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setSeeding(false);
    }
  }, [seeding, company, fetchAccounts, toast]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const handleAddAccount = () => {
    setSelectedAccount(null);
    setIsDialogOpen(true);
  };

  const handleEditAccount = (account: Account) => {
    setSelectedAccount(account);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (account: Account) => {
    setAccountToDelete(account);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteAccount = async () => {
    if (accountToDelete && accountToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "accounts", accountToDelete.id));
            toast({
                title: "Éxito",
                description: `La cuenta "${accountToDelete.nombre}" ha sido eliminada.`,
            });
            await fetchAccounts();
        } catch (error) {
            console.error("Error deleting account: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar la cuenta.",
                variant: "destructive",
            });
        } finally {
            setAccountToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveAccount = async (accountData: Omit<Account, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedAccount && selectedAccount.id) {
        const accountDoc = doc(db, "accounts", selectedAccount.id);
        await updateDoc(accountDoc, { ...accountData });
        toast({
            title: "Éxito",
            description: `La cuenta "${accountData.nombre}" ha sido actualizada.`,
        });
      } else {
        await addDoc(collection(db, "accounts"), accountData);
         toast({
            title: "Éxito",
            description: `La cuenta "${accountData.nombre}" ha sido creada.`,
        });
      }
      await fetchAccounts();
    } catch (error) {
      console.error("Error saving account: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar la cuenta.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Plan de Cuentas", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre', 'Movimiento', 'Monetario', 'Categoría']],
      body: sortedAccounts.map(acc => [
        acc.codigo,
        acc.nombre,
        acc.movimiento ? 'Sí' : 'No',
        acc.monetario ? 'Sí' : 'No',
        acc.categoria
      ]),
      startY: 20,
    });
    doc.save('plan-de-cuentas.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedAccounts.map(acc => ({
        'Código': acc.codigo,
        'Nombre': acc.nombre,
        'Movimiento': acc.movimiento ? 'Sí' : 'No',
        'Monetario': acc.monetario ? 'Sí' : 'No',
        'Categoría': acc.categoria
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Plan de Cuentas');
    XLSX.writeFile(workbook, 'plan-de-cuentas.xlsx');
  };
  
  const sortedAccounts = [...accounts].sort((a, b) => a.codigo.localeCompare(b.codigo));

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Plan de Cuentas</h1>
          <p className="text-muted-foreground">Gestiona tu plan de cuentas aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={accounts.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={accounts.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddAccount}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Cuenta
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead className="text-center">Movimiento</TableHead>
              <TableHead className="text-center">Monetario</TableHead>
              <TableHead className="text-center">Categoría</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={6}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : sortedAccounts.length > 0 ? (
              sortedAccounts.map((account) => (
                <TableRow key={account.id}>
                  <TableCell className="font-medium">{account.codigo}</TableCell>
                  <TableCell>{account.nombre}</TableCell>
                  <TableCell className="text-center">
                    <Checkbox checked={account.movimiento} disabled />
                  </TableCell>
                  <TableCell className="text-center">
                    <Checkbox checked={account.monetario} disabled />
                  </TableCell>
                  <TableCell className="text-center">{account.categoria}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditAccount(account)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(account)} className="text-destructive focus:text-destructive">
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
                 <TableRow>
                    <TableCell colSpan={6} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron cuentas</h3>
                            <p className="text-muted-foreground">La base de datos parece estar vacía.</p>
                            <Button onClick={seedDatabase} loading={seeding}>
                                Cargar Cuentas Iniciales
                            </Button>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <AccountFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveAccount}
        account={selectedAccount}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente la cuenta "{accountToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteAccount} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
