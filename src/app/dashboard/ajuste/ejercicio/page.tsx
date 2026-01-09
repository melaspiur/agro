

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
import { getDbInstance } from "@/lib/firebase";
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
import { EjercicioFormDialog, Ejercicio } from "@/components/ejercicio-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format } from "date-fns";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Checkbox } from "@/components/ui/checkbox";


export default function EjercicioPage() {
  const [ejercicios, setEjercicios] = useState<Ejercicio[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedEjercicio, setSelectedEjercicio] = useState<Ejercicio | null>(null);
  const [ejercicioToDelete, setEjercicioToDelete] = useState<Ejercicio | null>(null);
  const { toast } = useToast();

  const fetchEjercicios = useCallback(async () => {
    setLoading(true);
    try {
      const db = getDbInstance();
      const ejerciciosCollection = collection(db, "ejercicios");
      const ejerciciosSnapshot = await getDocs(ejerciciosCollection);
      
      if (ejerciciosSnapshot.empty) {
        // Si no hay ejercicios, crea uno por defecto para 2025-2026
        const newEjercicio: Omit<Ejercicio, 'id'> = {
          numero: 1,
          activado: true,
          fechaInicio: new Date('2025-01-01T03:00:00.000Z'),
          fechaCierre: new Date('2026-12-31T03:00:00.000Z'),
        };
        const docRef = await addDoc(collection(db, "ejercicios"), newEjercicio);
        setEjercicios([{ ...newEjercicio, id: docRef.id }]);
        toast({
          title: "Ejercicio Inicial Creado",
          description: "Se ha creado un ejercicio por defecto para 2025-2026.",
        });
      } else {
        const ejerciciosList = ejerciciosSnapshot.docs.map(doc => {
            const data = doc.data();
            return { 
            id: doc.id, 
            ...data,
            // Convert Firestore Timestamps to JS Date objects
            fechaInicio: data.fechaInicio.toDate(),
            fechaCierre: data.fechaCierre.toDate(),
            } as Ejercicio
        });
        setEjercicios(ejerciciosList);
      }
    } catch (error: any) {
      console.error("Error fetching ejercicios: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los ejercicios. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchEjercicios();
  }, [fetchEjercicios]);

  const handleAddEjercicio = () => {
    setSelectedEjercicio(null);
    setIsDialogOpen(true);
  };

  const handleEditEjercicio = (ejercicio: Ejercicio) => {
    setSelectedEjercicio(ejercicio);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (ejercicio: Ejercicio) => {
    setEjercicioToDelete(ejercicio);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteEjercicio = async () => {
    if (ejercicioToDelete && ejercicioToDelete.id) {
        try {
            const db = getDbInstance();
            await deleteDoc(doc(db, "ejercicios", ejercicioToDelete.id));
            toast({
                title: "Éxito",
                description: `El ejercicio N° ${ejercicioToDelete.numero} ha sido eliminado.`,
            });
            await fetchEjercicios();
        } catch (error) {
            console.error("Error deleting ejercicio: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el ejercicio.",
                variant: "destructive",
            });
        } finally {
            setEjercicioToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveEjercicio = async (ejercicioData: Omit<Ejercicio, 'id'>) => {
    try {
      const db = getDbInstance();
      if (selectedEjercicio && selectedEjercicio.id) {
        const ejercicioDoc = doc(db, "ejercicios", selectedEjercicio.id);
        await updateDoc(ejercicioDoc, { ...ejercicioData });
        toast({
            title: "Éxito",
            description: `El ejercicio N° ${ejercicioData.numero} ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "ejercicios"), ejercicioData);
         toast({
            title: "Éxito",
            description: `El ejercicio N° ${ejercicioData.numero} ha sido creado.`,
        });
      }
      await fetchEjercicios();
    } catch (error) {
      console.error("Error saving ejercicio: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el ejercicio.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Ejercicios Contables", 14, 16);
    (doc as any).autoTable({
      head: [['Número', 'Fecha de Inicio', 'Fecha de Cierre', 'Activado']],
      body: sortedEjercicios.map(e => [
        e.numero,
        format(e.fechaInicio, 'dd/MM/yyyy'),
        format(e.fechaCierre, 'dd/MM/yyyy'),
        e.activado ? 'Sí' : 'No',
      ]),
      startY: 20,
    });
    doc.save('ejercicios-contables.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedEjercicios.map(e => ({
        'Número': e.numero,
        'Fecha de Inicio': format(e.fechaInicio, 'dd/MM/yyyy'),
        'Fecha de Cierre': format(e.fechaCierre, 'dd/MM/yyyy'),
        'Activado': e.activado ? 'Sí' : 'No',
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Ejercicios Contables');
    XLSX.writeFile(workbook, 'ejercicios-contables.xlsx');
  };
  
  const sortedEjercicios = [...ejercicios].sort((a, b) => a.numero - b.numero);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Ejercicio Contable</h1>
          <p className="text-muted-foreground">Gestiona tu ejercicio contable aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={ejercicios.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={ejercicios.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddEjercicio}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Ejercicio
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Número</TableHead>
              <TableHead>Fecha de Inicio</TableHead>
              <TableHead>Fecha de Cierre</TableHead>
              <TableHead className="text-center">Activado</TableHead>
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
            ) : sortedEjercicios.length > 0 ? (
              sortedEjercicios.map((ejercicio) => (
                <TableRow key={ejercicio.id}>
                  <TableCell className="font-medium">{ejercicio.numero}</TableCell>
                  <TableCell>{format(ejercicio.fechaInicio, 'dd/MM/yyyy')}</TableCell>
                  <TableCell>{format(ejercicio.fechaCierre, 'dd/MM/yyyy')}</TableCell>
                   <TableCell className="text-center">
                    <Checkbox checked={ejercicio.activado} disabled />
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditEjercicio(ejercicio)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(ejercicio)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron ejercicios</h3>
                            <p className="text-muted-foreground">Puedes empezar creando uno nuevo.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <EjercicioFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveEjercicio}
        ejercicio={selectedEjercicio}
        existingNumbers={ejercicios.map(e => e.numero)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el ejercicio N° {ejercicioToDelete?.numero}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteEjercicio} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
