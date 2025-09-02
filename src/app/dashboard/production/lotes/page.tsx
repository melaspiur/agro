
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
import { LoteFormDialog, Lote } from "@/components/lote-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Campo } from "@/components/campo-form-dialog";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

export default function LotesPage() {
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedLote, setSelectedLote] = useState<Lote | null>(null);
  const [loteToDelete, setLoteToDelete] = useState<Lote | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [lotesSnap, camposSnap] = await Promise.all([
          getDocs(collection(db, "lotes")),
          getDocs(collection(db, "campos"))
      ]);
      
      const camposData = new Map(camposSnap.docs.map(doc => [doc.id, (doc.data() as Campo).nombre]));

      const lotesList = lotesSnap.docs.map(doc => {
          const data = doc.data() as Lote;
          return { 
              id: doc.id,
              ...data,
              campoNombre: camposData.get(data.campoId) || "N/A",
          }
      });
      setLotes(lotesList);

    } catch (error: any) {
      console.error("Error fetching data: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los datos. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleAddLote = () => {
    setSelectedLote(null);
    setIsDialogOpen(true);
  };

  const handleEditLote = (lote: Lote) => {
    setSelectedLote(lote);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (lote: Lote) => {
    setLoteToDelete(lote);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteLote = async () => {
    if (loteToDelete && loteToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "lotes", loteToDelete.id));
            toast({
                title: "Éxito",
                description: `El lote "${loteToDelete.descripcion}" ha sido eliminado.`,
            });
            await fetchData();
        } catch (error) {
            console.error("Error deleting lote: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el lote.",
                variant: "destructive",
            });
        } finally {
            setLoteToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveLote = async (loteData: Omit<Lote, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedLote && selectedLote.id) {
        const loteDoc = doc(db, "lotes", selectedLote.id);
        await updateDoc(loteDoc, { ...loteData });
        toast({
            title: "Éxito",
            description: `El lote "${loteData.descripcion}" ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "lotes"), loteData);
         toast({
            title: "Éxito",
            description: `El lote "${loteData.descripcion}" ha sido creado.`,
        });
      }
      await fetchData();
    } catch (error) {
      console.error("Error saving lote: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el lote.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Lotes", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Descripción', 'Campo']],
      body: sortedLotes.map(l => [
        l.codigo,
        l.descripcion,
        l.campoNombre
      ]),
      startY: 20,
    });
    doc.save('listado-lotes.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedLotes.map(l => ({
        'Código': l.codigo,
        'Descripción': l.descripcion,
        'Campo': l.campoNombre
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Lotes');
    XLSX.writeFile(workbook, 'listado-lotes.xlsx');
  };
  
  const sortedLotes = [...lotes].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Lotes</h1>
          <p className="text-muted-foreground">Gestiona tus lotes o cuadros aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={lotes.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={lotes.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddLote}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Lote
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead>Campo</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={4}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : sortedLotes.length > 0 ? (
              sortedLotes.map((lote) => (
                <TableRow key={lote.id}>
                  <TableCell className="font-medium">{lote.codigo}</TableCell>
                  <TableCell>{lote.descripcion}</TableCell>
                  <TableCell>{lote.campoNombre}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditLote(lote)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(lote)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron lotes</h3>
                            <p className="text-muted-foreground">Puedes empezar creando uno nuevo.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <LoteFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveLote}
        lote={selectedLote}
        existingCodes={lotes.map(l => l.codigo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el lote "{loteToDelete?.descripcion}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteLote} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
