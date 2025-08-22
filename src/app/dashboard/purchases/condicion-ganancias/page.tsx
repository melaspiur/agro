
"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown } from "lucide-react";
import { CondicionGananciasFormDialog, CondicionGanancias } from "@/components/condicion-ganancias-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';

export default function CondicionGananciasPage() {
  const [condiciones, setCondiciones] = useState<CondicionGanancias[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedCondicion, setSelectedCondicion] = useState<CondicionGanancias | null>(null);
  const [condicionToDelete, setCondicionToDelete] = useState<CondicionGanancias | null>(null);
  const { toast } = useToast();

  const fetchCondiciones = useCallback(async () => {
    setLoading(true);
    try {
      const q = collection(db, "condicionesGanancias");
      const querySnapshot = await getDocs(q);
      const list = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as CondicionGanancias));
      setCondiciones(list);
    } catch (error: any) {
      console.error("Error fetching condiciones: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las condiciones de ganancias. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchCondiciones();
  }, [fetchCondiciones]);

  const handleAdd = () => {
    setSelectedCondicion(null);
    setIsDialogOpen(true);
  };

  const handleEdit = (item: CondicionGanancias) => {
    setSelectedCondicion(item);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (item: CondicionGanancias) => {
    setCondicionToDelete(item);
    setIsAlertDialogOpen(true);
  };

  const handleDelete = async () => {
    if (condicionToDelete && condicionToDelete.id) {
        try {
            await deleteDoc(doc(db, "condicionesGanancias", condicionToDelete.id));
            toast({
                title: "Éxito",
                description: `La condición "${condicionToDelete.nombre}" ha sido eliminada.`,
            });
            await fetchCondiciones();
        } catch (error) {
            console.error("Error deleting item: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar la condición.",
                variant: "destructive",
            });
        } finally {
            setCondicionToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSave = async (data: Omit<CondicionGanancias, 'id'>) => {
    try {
      if (selectedCondicion && selectedCondicion.id) {
        const itemDoc = doc(db, "condicionesGanancias", selectedCondicion.id);
        await updateDoc(itemDoc, { ...data });
        toast({
            title: "Éxito",
            description: `La condición "${data.nombre}" ha sido actualizada.`,
        });
      } else {
        await addDoc(collection(db, "condicionesGanancias"), data);
         toast({
            title: "Éxito",
            description: `La condición "${data.nombre}" ha sido creada.`,
        });
      }
      await fetchCondiciones();
    } catch (error) {
      console.error("Error saving item: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar la condición.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Condiciones de Ganancias", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre', 'Porcentaje', 'Cuenta Contable']],
      body: sortedCondiciones.map(item => [
        item.codigo,
        item.nombre,
        `${item.porcentaje}%`,
        item.cuentaContable,
      ]),
      startY: 20,
    });
    doc.save('condiciones-ganancias.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedCondiciones.map(item => ({
        'Código': item.codigo,
        'Nombre': item.nombre,
        'Porcentaje': item.porcentaje,
        'Cuenta Contable': item.cuentaContable,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Condiciones Ganancias');
    XLSX.writeFile(workbook, 'condiciones-ganancias.xlsx');
  };
  
  const sortedCondiciones = [...condiciones].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Condición de Ganancias</h1>
          <p className="text-muted-foreground">Define las categorías para la retención de ganancias a proveedores.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={condiciones.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={condiciones.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAdd}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Condición
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Porcentaje</TableHead>
              <TableHead>Cuenta Contable</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={5}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : sortedCondiciones.length > 0 ? (
              sortedCondiciones.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">{item.codigo}</TableCell>
                  <TableCell>{item.nombre}</TableCell>
                  <TableCell>{item.porcentaje}%</TableCell>
                  <TableCell>{item.cuentaContable}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEdit(item)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(item)} className="text-destructive focus:text-destructive">
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
                 <TableRow>
                    <TableCell colSpan={5} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron condiciones</h3>
                            <p className="text-muted-foreground">Puedes empezar creando una nueva.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <CondicionGananciasFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSave}
        condicion={selectedCondicion}
        existingCodes={condiciones.map(c => c.codigo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente la condición "{condicionToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
