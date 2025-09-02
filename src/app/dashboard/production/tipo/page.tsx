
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
import { TipoProduccionFormDialog, TipoProduccion } from "@/components/tipo-produccion-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

export default function TipoProduccionPage() {
  const [tipos, setTipos] = useState<TipoProduccion[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedTipo, setSelectedTipo] = useState<TipoProduccion | null>(null);
  const [tipoToDelete, setTipoToDelete] = useState<TipoProduccion | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchTipos = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const tiposCollection = collection(db, "tiposProduccion");
      const tiposSnapshot = await getDocs(tiposCollection);
      const tiposList = tiposSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as TipoProduccion));
      setTipos(tiposList);
    } catch (error: any) {
      console.error("Error fetching tipos: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los tipos de producción. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchTipos();
  }, [fetchTipos]);

  const handleAddTipo = () => {
    setSelectedTipo(null);
    setIsDialogOpen(true);
  };

  const handleEditTipo = (tipo: TipoProduccion) => {
    setSelectedTipo(tipo);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (tipo: TipoProduccion) => {
    setTipoToDelete(tipo);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteTipo = async () => {
    if (tipoToDelete && tipoToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "tiposProduccion", tipoToDelete.id));
            toast({
                title: "Éxito",
                description: `El tipo "${tipoToDelete.nombre}" ha sido eliminado.`,
            });
            await fetchTipos();
        } catch (error) {
            console.error("Error deleting tipo: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el tipo.",
                variant: "destructive",
            });
        } finally {
            setTipoToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveTipo = async (tipoData: Omit<TipoProduccion, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedTipo && selectedTipo.id) {
        const tipoDoc = doc(db, "tiposProduccion", selectedTipo.id);
        await updateDoc(tipoDoc, { ...tipoData });
        toast({
            title: "Éxito",
            description: `El tipo "${tipoData.nombre}" ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "tiposProduccion"), tipoData);
         toast({
            title: "Éxito",
            description: `El tipo "${tipoData.nombre}" ha sido creado.`,
        });
      }
      await fetchTipos();
    } catch (error) {
      console.error("Error saving tipo: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el tipo.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Tipos de Producción", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre']],
      body: sortedTipos.map(c => [
        c.codigo,
        c.nombre,
      ]),
      startY: 20,
    });
    doc.save('listado-tipos-produccion.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedTipos.map(c => ({
        'Código': c.codigo,
        'Nombre': c.nombre,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Tipos');
    XLSX.writeFile(workbook, 'listado-tipos-produccion.xlsx');
  };
  
  const sortedTipos = [...tipos].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Tipos de Producción</h1>
          <p className="text-muted-foreground">Gestiona tus tipos de producción aquí (Ej: Trigo, Maíz, Cría, etc.).</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={tipos.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={tipos.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddTipo}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Tipo
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>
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
            ) : sortedTipos.length > 0 ? (
              sortedTipos.map((tipo) => (
                <TableRow key={tipo.id}>
                  <TableCell className="font-medium">{tipo.codigo}</TableCell>
                  <TableCell>{tipo.nombre}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditTipo(tipo)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(tipo)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron tipos</h3>
                            <p className="text-muted-foreground">Puedes empezar creando uno nuevo.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <TipoProduccionFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveTipo}
        tipo={selectedTipo}
        existingCodes={tipos.map(p => p.codigo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el tipo "{tipoToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteTipo} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
