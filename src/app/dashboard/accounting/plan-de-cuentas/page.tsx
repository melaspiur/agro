"use client";

import React, { useState } from "react";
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
import { MoreHorizontal, PlusCircle } from "lucide-react";
import { AccountFormDialog, Account } from "@/components/account-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

// Mock data based on your requirements
const initialAccounts: Account[] = [
  { id: "1", codigo: "10101010", nombre: "Caja Principal", movimiento: true, monetario: true, categoria: 1 },
  { id: "2", codigo: "10101020", nombre: "Banco Nación C/C", movimiento: true, monetario: true, categoria: 1 },
  { id: "3", codigo: "40101010", nombre: "Ventas de Mercaderías", movimiento: true, monetario: false, categoria: 4 },
  { id: "4", codigo: "60101010", nombre: "Costo de Mercaderías Vendidas", movimiento: true, monetario: false, categoria: 5 },
  { id: "5", codigo: "10201010", nombre: "Deudores por Ventas", movimiento: false, monetario: true, categoria: 1 },
];


export default function PlanDeCuentasPage() {
  const [accounts, setAccounts] = useState<Account[]>(initialAccounts);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [accountToDelete, setAccountToDelete] = useState<Account | null>(null);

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

  const handleDeleteAccount = () => {
    if (accountToDelete) {
        setAccounts(accounts.filter((acc) => acc.id !== accountToDelete.id));
        setAccountToDelete(null);
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveAccount = (accountData: Account) => {
    if (selectedAccount) {
      // Edit
      setAccounts(
        accounts.map((acc) =>
          acc.id === selectedAccount.id ? { ...acc, ...accountData } : acc
        )
      );
    } else {
      // Add
      setAccounts([...accounts, { ...accountData, id: (accounts.length + 1).toString() }]);
    }
  };
  
  const sortedAccounts = [...accounts].sort((a, b) => a.codigo.localeCompare(b.codigo));

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Plan de Cuentas</h1>
          <p className="text-muted-foreground">Gestiona tu plan de cuentas aquí.</p>
        </div>
        <Button onClick={handleAddAccount}>
          <PlusCircle className="mr-2 h-4 w-4" />
          Agregar Cuenta
        </Button>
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
            {sortedAccounts.map((account) => (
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
            ))}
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
              Esta acción no se puede deshacer. Esto eliminará permanentemente la cuenta
               "{accountToDelete?.nombre}".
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
