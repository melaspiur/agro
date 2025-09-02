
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
import { PercepcionFormDialog, Percepcion } from "@/components/percepcion-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

export default function PercepcionesPage() {
  const [percepciones, setPercepciones] = useState<Percepcion[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedPercepcion, setSelectedPercepcion] = useState<Percepcion | null>(null);
  const [percepcionToDelete, setPercepcionToDelete] = useState<Percepcion | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchPercepciones = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const percepcionesCollection = collection(db, "percepciones");
      const percepcionesSnapshot = await getDocs(percepcionesCollection);
      const percepcionesList = percepcionesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Percepcion));
      setPercepciones(percepcionesList);
    } catch (error: any) {
      console.error("Error fetching percepciones: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las percepciones. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchPercepciones();
  }, [fetchPercepciones]);

  const handleAddPercepcion = () => {
    setSelectedPercepcion(null);
    setIsDialogOpen(true);
  };

  const handleEditPercepcion = (percepcion: Percepcion) => {
    setSelectedPercepcion(percepcion);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (percepcion: Percepcion) => {
    setPercepcionToDelete(percepcion);
    setIsAlertDialogOpen(true);
  };

  const handleDeletePercepcion = async () => {
    if (percepcionToDelete && percepcionToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "percepciones", percepcionToDelete.id));
            toast({
                title: "Éxito",
                description: `La percepción "${percepcionToDelete.nombre}" ha sido eliminada.`,
            });
            await fetchPercepciones();
        } catch (error) {
            console.error("Error deleting percepción: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar la percepción.",
                variant: "destructive",
            });
        } finally {
            setPercepcionToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSavePercepcion = async (percepcionData: Omit<Percepcion, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedPercepcion && selectedPercepcion.id) {
        const percepcionDoc = doc(db, "percepciones", selectedPercepcion.id);
        await updateDoc(percepcionDoc, { ...percepcionData });
        toast({
            title: "Éxito",
            description: `La percepción "${percepcionData.nombre}" ha sido actualizada.`,
        });
      } else {
        await addDoc(collection(db, "percepciones"), percepcionData);
         toast({
            title: "Éxito",
            description: `La percepción "${percepcionData.nombre}" ha sido creada.`,
        });
      }
      await fetchPercepciones();
    } catch (error) {
      console.error("Error saving percepción: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar la percepción.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Percepciones", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre', 'Cuenta Contable']],
      body: sortedPercepciones.map(p => [
        p.codigo,
        p.nombre,
        p.cuentaContable,
      ]),
      startY: 20,
    });
    doc.save('listado-percepciones.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedPercepciones.map(p => ({
        'Código': p.codigo,
        'Nombre': p.nombre,
        'Cuenta Contable': p.cuentaContable,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Percepciones');
    XLSX.writeFile(workbook, 'listado-percepciones.xlsx');
  };
  
  const sortedPercepciones = [...percepciones].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Percepciones de Compra</h1>
          <p className="text-muted-foreground">Gestiona tus percepciones aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={percepciones.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={percepciones.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddPercepcion}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Percepción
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
            ) : sortedPercepciones.length > 0 ? (
              sortedPercepciones.map((percepcion) => (
                <TableRow key={percepcion.id}>
                  <TableCell className="font-medium">{percepcion.codigo}</TableCell>
                  <TableCell>{percepcion.nombre}</TableCell>
                  <TableCell>{percepcion.cuentaContable}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditPercepcion(percepcion)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(percepcion)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron percepciones</h3>
                            <p className="text-muted-foreground">Puedes empezar creando una nueva.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <PercepcionFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSavePercepcion}
        percepcion={selectedPercepcion}
        existingCodes={percepciones.map(p => p.codigo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente la percepción "{percepcionToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeletePercepcion} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
