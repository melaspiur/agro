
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown } from "lucide-react";
import { RetencionFormDialog, Retencion } from "@/components/retencion-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useCompany } from "@/context/company-context";

export default function RetencionesPage() {
  const [retenciones, setRetenciones] = useState<Retencion[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedRetencion, setSelectedRetencion] = useState<Retencion | null>(null);
  const [retencionToDelete, setRetencionToDelete] = useState<Retencion | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchRetenciones = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const retencionesCollection = collection(db, "retenciones");
      const retencionesSnapshot = await getDocs(retencionesCollection);
      const retencionesList = retencionesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Retencion));
      setRetenciones(retencionesList);
    } catch (error: any) {
      console.error("Error fetching retenciones: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las retenciones. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchRetenciones();
  }, [fetchRetenciones]);

  const handleAddRetencion = () => {
    setSelectedRetencion(null);
    setIsDialogOpen(true);
  };

  const handleEditRetencion = (retencion: Retencion) => {
    setSelectedRetencion(retencion);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (retencion: Retencion) => {
    setRetencionToDelete(retencion);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteRetencion = async () => {
    if (retencionToDelete && retencionToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "retenciones", retencionToDelete.id));
            toast({
                title: "Éxito",
                description: `La retención "${retencionToDelete.nombre}" ha sido eliminada.`,
            });
            await fetchRetenciones();
        } catch (error) {
            console.error("Error deleting retención: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar la retención.",
                variant: "destructive",
            });
        } finally {
            setRetencionToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveRetencion = async (retencionData: Omit<Retencion, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedRetencion && selectedRetencion.id) {
        const retencionDoc = doc(db, "retenciones", selectedRetencion.id);
        await updateDoc(retencionDoc, { ...retencionData });
        toast({
            title: "Éxito",
            description: `La retención "${retencionData.nombre}" ha sido actualizada.`,
        });
      } else {
        await addDoc(collection(db, "retenciones"), retencionData);
         toast({
            title: "Éxito",
            description: `La retención "${retencionData.nombre}" ha sido creada.`,
        });
      }
      await fetchRetenciones();
    } catch (error) {
      console.error("Error saving retención: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar la retención.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Retenciones", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre', 'Cuenta Contable']],
      body: sortedRetenciones.map(p => [
        p.codigo,
        p.nombre,
        p.cuentaContable,
      ]),
      startY: 20,
    });
    doc.save('listado-retenciones.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedRetenciones.map(p => ({
        'Código': p.codigo,
        'Nombre': p.nombre,
        'Cuenta Contable': p.cuentaContable,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Retenciones');
    XLSX.writeFile(workbook, 'listado-retenciones.xlsx');
  };
  
  const sortedRetenciones = [...retenciones].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Retenciones de Pago</h1>
          <p className="text-muted-foreground">Gestiona los tipos de retenciones que aplicas a tus proveedores.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={retenciones.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={retenciones.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddRetencion}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Retención
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead>Cuenta Contable</TableHead>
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
            ) : sortedRetenciones.length > 0 ? (
              sortedRetenciones.map((retencion) => (
                <TableRow key={retencion.id}>
                  <TableCell className="font-medium">{retencion.codigo}</TableCell>
                  <TableCell>{retencion.nombre}</TableCell>
                  <TableCell>{retencion.cuentaContable}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditRetencion(retencion)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(retencion)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron retenciones</h3>
                            <p className="text-muted-foreground">Puedes empezar creando una nueva.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <RetencionFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveRetencion}
        retencion={selectedRetencion}
        existingCodes={retenciones.map(p => p.codigo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente la retención "{retencionToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteRetencion} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
