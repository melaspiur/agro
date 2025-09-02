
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
import { AlmacenFormDialog, Almacen } from "@/components/almacen-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";


export default function AlmacenesPage() {
  const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedAlmacen, setSelectedAlmacen] = useState<Almacen | null>(null);
  const [almacenToDelete, setAlmacenToDelete] = useState<Almacen | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchAlmacenes = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const almacenesCollection = collection(db, "almacenes");
      const almacenesSnapshot = await getDocs(almacenesCollection);
      const almacenesList = almacenesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Almacen));
      setAlmacenes(almacenesList);
    } catch (error: any) {
      console.error("Error fetching almacenes: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los almacenes. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchAlmacenes();
  }, [fetchAlmacenes]);

  const handleAddAlmacen = () => {
    setSelectedAlmacen(null);
    setIsDialogOpen(true);
  };

  const handleEditAlmacen = (almacen: Almacen) => {
    setSelectedAlmacen(almacen);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (almacen: Almacen) => {
    setAlmacenToDelete(almacen);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteAlmacen = async () => {
    if (almacenToDelete && almacenToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "almacenes", almacenToDelete.id));
            toast({
                title: "Éxito",
                description: `El almacén "${almacenToDelete.nombre}" ha sido eliminado.`,
            });
            await fetchAlmacenes();
        } catch (error) {
            console.error("Error deleting almacen: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el almacén.",
                variant: "destructive",
            });
        } finally {
            setAlmacenToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveAlmacen = async (almacenData: Omit<Almacen, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedAlmacen && selectedAlmacen.id) {
        const almacenDoc = doc(db, "almacenes", selectedAlmacen.id);
        await updateDoc(almacenDoc, { ...almacenData });
        toast({
            title: "Éxito",
            description: `El almacén "${almacenData.nombre}" ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "almacenes"), almacenData);
         toast({
            title: "Éxito",
            description: `El almacén "${almacenData.nombre}" ha sido creado.`,
        });
      }
      await fetchAlmacenes();
    } catch (error) {
      console.error("Error saving almacen: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el almacén.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Almacenes", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre']],
      body: sortedAlmacenes.map(alm => [
        alm.codigo,
        alm.nombre,
      ]),
      startY: 20,
    });
    doc.save('listado-almacenes.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedAlmacenes.map(alm => ({
        'Código': alm.codigo,
        'Nombre': alm.nombre,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Almacenes');
    XLSX.writeFile(workbook, 'listado-almacenes.xlsx');
  };
  
  const sortedAlmacenes = [...almacenes].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Almacenes</h1>
          <p className="text-muted-foreground">Gestiona tus almacenes aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={almacenes.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={almacenes.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddAlmacen}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Almacén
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
            ) : sortedAlmacenes.length > 0 ? (
              sortedAlmacenes.map((almacen) => (
                <TableRow key={almacen.id}>
                  <TableCell className="font-medium">{almacen.codigo}</TableCell>
                  <TableCell>{almacen.nombre}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditAlmacen(almacen)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(almacen)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron almacenes</h3>
                            <p className="text-muted-foreground">La base de datos parece estar vacía.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <AlmacenFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveAlmacen}
        almacen={selectedAlmacen}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el almacén "{almacenToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteAlmacen} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

    