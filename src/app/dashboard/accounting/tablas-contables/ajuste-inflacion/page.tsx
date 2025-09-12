
"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
} from "firebase/firestore";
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
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown, TrendingUp } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { AjusteInflacionFormDialog, IndiceAjuste } from "@/components/ajuste-inflacion-form-dialog";

export default function AjusteInflacionPage() {
  const [indices, setIndices] = useState<IndiceAjuste[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedIndice, setSelectedIndice] = useState<IndiceAjuste | null>(null);
  const [indiceToDelete, setIndiceToDelete] = useState<IndiceAjuste | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchIndices = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const q = query(collection(db, "indicesAjuste"), orderBy("periodo", "desc"));
      const querySnapshot = await getDocs(q);
      const list = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as IndiceAjuste));
      setIndices(list);
    } catch (error: any) {
      console.error("Error fetching indices: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los índices. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchIndices();
  }, [fetchIndices]);

  const handleAdd = () => {
    setSelectedIndice(null);
    setIsDialogOpen(true);
  };

  const handleEdit = (item: IndiceAjuste) => {
    setSelectedIndice(item);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (item: IndiceAjuste) => {
    setIndiceToDelete(item);
    setIsAlertDialogOpen(true);
  };

  const handleDelete = async () => {
    if (indiceToDelete && indiceToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "indicesAjuste", indiceToDelete.id));
            toast({ title: "Éxito", description: `El índice del período ${indiceToDelete.periodo} ha sido eliminado.` });
            await fetchIndices();
        } catch (error) {
            console.error("Error deleting indice: ", error);
            toast({ title: "Error", description: "No se pudo eliminar el índice.", variant: "destructive" });
        } finally {
            setIndiceToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSave = async (data: Omit<IndiceAjuste, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedIndice && selectedIndice.id) {
        const itemDoc = doc(db, "indicesAjuste", selectedIndice.id);
        await updateDoc(itemDoc, { ...data });
        toast({ title: "Éxito", description: `El índice ha sido actualizado.` });
      } else {
        await addDoc(collection(db, "indicesAjuste"), data);
         toast({ title: "Éxito", description: `El índice ha sido creado.` });
      }
      await fetchIndices();
    } catch (error) {
      console.error("Error saving indice: ", error);
       toast({ title: "Error", description: "No se pudo guardar el índice.", variant: "destructive" });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const formatCoefficient = (value: number) => {
    return value.toLocaleString('es-AR', {
        minimumFractionDigits: 6,
        maximumFractionDigits: 6
    });
  }

  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Índices de Ajuste por Inflación", 14, 16);
    (doc as any).autoTable({
      head: [['Período', 'Índice']],
      body: indices.map(i => [i.periodo, formatCoefficient(i.indice)]),
      startY: 20,
    });
    doc.save('indices-ajuste-inflacion.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      indices.map(i => ({
        'Período': i.periodo,
        'Índice': i.indice,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Indices');
    XLSX.writeFile(workbook, 'indices-ajuste-inflacion.xlsx');
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <TrendingUp />
            Ajuste por Inflación
          </h1>
          <p className="text-muted-foreground">Gestiona los índices mensuales para el ajuste por inflación.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={indices.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={indices.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAdd}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Índice
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Período</TableHead>
              <TableHead className="text-right">Índice</TableHead>
              <TableHead className="w-[50px]">
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={3}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : indices.length > 0 ? (
              indices.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">{item.periodo}</TableCell>
                  <TableCell className="text-right font-mono">{formatCoefficient(item.indice)}</TableCell>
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
                    <TableCell colSpan={3} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron índices</h3>
                            <p className="text-muted-foreground">Puedes empezar creando uno nuevo.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <AjusteInflacionFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSave}
        indice={selectedIndice}
        existingPeriods={indices.map(i => i.periodo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el índice del período {indiceToDelete?.periodo}.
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

