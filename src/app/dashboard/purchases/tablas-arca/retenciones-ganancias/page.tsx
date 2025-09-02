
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, PlusCircle, ServerCrash, FileText, FileDown } from "lucide-react";
import { RetencionGananciasFormDialog, RetencionGanancias } from "@/components/retencion-ganancias-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { initialRetencionesGanancias } from "@/lib/seed-data-retenciones-ganancias";
import { useCompany } from "@/context/company-context";

export default function RetencionesGananciasPage() {
  const [retenciones, setRetenciones] = useState<RetencionGanancias[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedRetencion, setSelectedRetencion] = useState<RetencionGanancias | null>(null);
  const [retencionToDelete, setRetencionToDelete] = useState<RetencionGanancias | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchRetenciones = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const retencionesCollection = collection(db, "retencionesGanancias");
      const retencionesSnapshot = await getDocs(retencionesCollection);
      const retencionesList = retencionesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as RetencionGanancias));
      setRetenciones(retencionesList);
    } catch (error: any) {
      console.error("Error fetching retenciones de ganancias: ", error);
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
  
  const seedDatabase = useCallback(async () => {
    if (seeding || !company) return;
    const { db } = getFirebaseInstances(company);
    setSeeding(true);
  
    try {
      const retencionesCollection = collection(db, "retencionesGanancias");
      const snapshot = await getCountFromServer(retencionesCollection);
  
      if (snapshot.data().count === 0) {
        const batch = writeBatch(db);
        initialRetencionesGanancias.forEach((retencion) => {
          const docRef = doc(collection(db, "retencionesGanancias"));
          batch.set(docRef, retencion);
        });
        await batch.commit();
        toast({
          title: "Éxito",
          description: "La tabla de retenciones de ganancias inicial ha sido cargada.",
        });
        await fetchRetenciones();
      }
    } catch (error: any) {
      console.error("Error seeding database: ", error);
      toast({
        title: "Error de Carga Inicial",
        description: `No se pudo cargar la tabla inicial. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setSeeding(false);
    }
  }, [seeding, company, fetchRetenciones, toast]);

  useEffect(() => {
    fetchRetenciones();
  }, [fetchRetenciones]);

  const handleAddRetencion = () => {
    setSelectedRetencion(null);
    setIsDialogOpen(true);
  };

  const handleEditRetencion = (retencion: RetencionGanancias) => {
    setSelectedRetencion(retencion);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (retencion: RetencionGanancias) => {
    setRetencionToDelete(retencion);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteRetencion = async () => {
    if (retencionToDelete && retencionToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "retencionesGanancias", retencionToDelete.id));
            toast({
                title: "Éxito",
                description: `La retención "${retencionToDelete.descripcion}" ha sido eliminada.`,
            });
            await fetchRetenciones();
        } catch (error) {
            console.error("Error deleting retencion: ", error);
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

  const handleSaveRetencion = async (retencionData: Omit<RetencionGanancias, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedRetencion && selectedRetencion.id) {
        const retencionDoc = doc(db, "retencionesGanancias", selectedRetencion.id);
        await updateDoc(retencionDoc, { ...retencionData });
        toast({
            title: "Éxito",
            description: `La retención "${retencionData.descripcion}" ha sido actualizada.`,
        });
      } else {
        await addDoc(collection(db, "retencionesGanancias"), retencionData);
         toast({
            title: "Éxito",
            description: `La retención "${retencionData.descripcion}" ha sido creada.`,
        });
      }
      await fetchRetenciones();
    } catch (error) {
      console.error("Error saving retencion: ", error);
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
    doc.text("Tabla de Retenciones de Ganancias", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Descripción', 'Inscripto (%)', 'No Inscripto (%)', 'Monto No Sujeto']],
      body: sortedRetenciones.map(r => [
        r.codigo,
        r.descripcion,
        r.inscripto.toLocaleString('es-AR'),
        r.noInscripto.toLocaleString('es-AR'),
        r.montoNoSujeto.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })
      ]),
      startY: 20,
    });
    doc.save('retenciones-ganancias.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedRetenciones.map(r => ({
        'Código': r.codigo,
        'Descripción': r.descripcion,
        'Inscripto (%)': r.inscripto,
        'No Inscripto (%)': r.noInscripto,
        'Monto No Sujeto a Retención': r.montoNoSujeto,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Ret. Ganancias');
    XLSX.writeFile(workbook, 'retenciones-ganancias.xlsx');
  };
  
  const sortedRetenciones = [...retenciones].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Retenciones de Ganancias</h1>
          <p className="text-muted-foreground">Gestiona la tabla de retenciones de ganancias para pagos a proveedores.</p>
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
                Agregar Registro
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead className="text-right">Inscripto (%)</TableHead>
              <TableHead className="text-right">No Inscripto (%)</TableHead>
              <TableHead className="text-right">Monto No Sujeto</TableHead>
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
            ) : sortedRetenciones.length > 0 ? (
              sortedRetenciones.map((retencion) => (
                <TableRow key={retencion.id}>
                  <TableCell className="font-medium">{retencion.codigo}</TableCell>
                  <TableCell>{retencion.descripcion}</TableCell>
                  <TableCell className="text-right">{retencion.inscripto}%</TableCell>
                  <TableCell className="text-right">{retencion.noInscripto}%</TableCell>
                  <TableCell className="text-right font-mono">{retencion.montoNoSujeto.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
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
                    <TableCell colSpan={6} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron registros</h3>
                            <p className="text-muted-foreground">La base de datos parece estar vacía.</p>
                             <Button onClick={seedDatabase} loading={seeding}>
                                Cargar Tabla Inicial
                            </Button>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <RetencionGananciasFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveRetencion}
        retencion={selectedRetencion}
        existingCodes={retenciones.map(c => c.codigo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el registro "{retencionToDelete?.descripcion}".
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
