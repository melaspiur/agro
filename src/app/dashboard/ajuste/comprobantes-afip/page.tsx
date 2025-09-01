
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
import { ComprobanteAfipFormDialog, ComprobanteAfip } from "@/components/comprobante-afip-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { initialComprobantesAfip } from "@/lib/seed-data-comprobantes-afip";
import { useCompany } from "@/context/company-context";


export default function ComprobantesAfipPage() {
  const [comprobantes, setComprobantes] = useState<ComprobanteAfip[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedComprobante, setSelectedComprobante] = useState<ComprobanteAfip | null>(null);
  const [comprobanteToDelete, setComprobanteToDelete] = useState<ComprobanteAfip | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchComprobantes = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const comprobantesCollection = collection(db, "comprobantesAfip");
      const comprobantesSnapshot = await getDocs(comprobantesCollection);
      const comprobantesList = comprobantesSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ComprobanteAfip));
      setComprobantes(comprobantesList);
    } catch (error: any) {
      console.error("Error fetching comprobantes AFIP: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar los comprobantes. Error: ${error.message}`,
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
      const comprobantesCollection = collection(db, "comprobantesAfip");
      const snapshot = await getCountFromServer(comprobantesCollection);
  
      if (snapshot.data().count === 0) {
        const batch = writeBatch(db);
        initialComprobantesAfip.forEach((comprobante) => {
          const docRef = doc(collection(db, "comprobantesAfip"));
          batch.set(docRef, comprobante);
        });
        await batch.commit();
        toast({
          title: "Éxito",
          description: "Los comprobantes AFIP iniciales han sido cargados.",
        });
        await fetchComprobantes(); 
      }
    } catch (error: any) {
      console.error("Error seeding database: ", error);
      toast({
        title: "Error de Carga Inicial",
        description: `No se pudo cargar la lista de comprobantes. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setSeeding(false);
    }
  }, [seeding, company, fetchComprobantes, toast]);

  useEffect(() => {
    fetchComprobantes();
  }, [fetchComprobantes]);

  const handleAddComprobante = () => {
    setSelectedComprobante(null);
    setIsDialogOpen(true);
  };

  const handleEditComprobante = (comprobante: ComprobanteAfip) => {
    setSelectedComprobante(comprobante);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (comprobante: ComprobanteAfip) => {
    setComprobanteToDelete(comprobante);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteComprobante = async () => {
    if (comprobanteToDelete && comprobanteToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "comprobantesAfip", comprobanteToDelete.id));
            toast({
                title: "Éxito",
                description: `El comprobante "${comprobanteToDelete.nombre}" ha sido eliminado.`,
            });
            await fetchComprobantes();
        } catch (error) {
            console.error("Error deleting comprobante AFIP: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar el comprobante.",
                variant: "destructive",
            });
        } finally {
            setComprobanteToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveComprobante = async (comprobanteData: Omit<ComprobanteAfip, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedComprobante && selectedComprobante.id) {
        const comprobanteDoc = doc(db, "comprobantesAfip", selectedComprobante.id);
        await updateDoc(comprobanteDoc, { ...comprobanteData });
        toast({
            title: "Éxito",
            description: `El comprobante "${comprobanteData.nombre}" ha sido actualizado.`,
        });
      } else {
        await addDoc(collection(db, "comprobantesAfip"), comprobanteData);
         toast({
            title: "Éxito",
            description: `El comprobante "${comprobanteData.nombre}" ha sido creado.`,
        });
      }
      await fetchComprobantes();
    } catch (error) {
      console.error("Error saving comprobante AFIP: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar el comprobante.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Listado de Comprobantes AFIP", 14, 16);
    (doc as any).autoTable({
      head: [['Código', 'Nombre', 'Signo']],
      body: sortedComprobantes.map(c => [
        c.codigo,
        c.nombre,
        c.signo
      ]),
      startY: 20,
    });
    doc.save('comprobantes-afip.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedComprobantes.map(c => ({
        'Código': c.codigo,
        'Nombre': c.nombre,
        'Signo': c.signo,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Comprobantes AFIP');
    XLSX.writeFile(workbook, 'comprobantes-afip.xlsx');
  };
  
  const sortedComprobantes = [...comprobantes].sort((a, b) => a.codigo - b.codigo);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Comprobantes AFIP</h1>
          <p className="text-muted-foreground">Gestiona tus comprobantes de AFIP aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={comprobantes.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={comprobantes.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddComprobante}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Comprobante
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Código</TableHead>
              <TableHead>Nombre</TableHead>
              <TableHead className="text-center">Signo</TableHead>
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
            ) : sortedComprobantes.length > 0 ? (
              sortedComprobantes.map((comprobante) => (
                <TableRow key={comprobante.id}>
                  <TableCell className="font-medium">{comprobante.codigo}</TableCell>
                  <TableCell>{comprobante.nombre}</TableCell>
                  <TableCell className="text-center font-bold">{comprobante.signo}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditComprobante(comprobante)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(comprobante)} className="text-destructive focus:text-destructive">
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
                            <h3 className="text-lg font-semibold">No se encontraron comprobantes</h3>
                            <p className="text-muted-foreground">La base de datos parece estar vacía.</p>
                             <Button onClick={seedDatabase} loading={seeding}>
                                Cargar Comprobantes Iniciales
                            </Button>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <ComprobanteAfipFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveComprobante}
        comprobante={selectedComprobante}
        existingCodes={comprobantes.map(c => c.codigo)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente el comprobante "{comprobanteToDelete?.nombre}".
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteComprobante} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

    
