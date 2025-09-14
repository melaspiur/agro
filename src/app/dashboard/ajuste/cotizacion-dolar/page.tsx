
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
  Timestamp,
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
import { CotizacionDolarFormDialog, CotizacionDolar } from "@/components/cotizacion-dolar-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { format } from "date-fns";
import { useCompany } from "@/context/company-context";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';


export default function CotizacionDolarPage() {
  const [cotizaciones, setCotizaciones] = useState<CotizacionDolar[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedCotizacion, setSelectedCotizacion] = useState<CotizacionDolar | null>(null);
  const [cotizacionToDelete, setCotizacionToDelete] = useState<CotizacionDolar | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchCotizaciones = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const q = query(collection(db, "cotizacionDolar"), orderBy("fecha", "desc"));
      const querySnapshot = await getDocs(q);
      const list = querySnapshot.docs.map(doc => {
        const data = doc.data();
        const fecha = data.fecha && typeof data.fecha.toDate === 'function' 
            ? (data.fecha as Timestamp).toDate() 
            : data.fecha;

        return {
            id: doc.id,
            ...data,
            fecha: fecha,
        } as CotizacionDolar;
      });
      setCotizaciones(list);
    } catch (error: any) {
      console.error("Error fetching cotizaciones: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las cotizaciones. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [company, toast]);

  useEffect(() => {
    fetchCotizaciones();
  }, [fetchCotizaciones]);

  const handleAdd = () => {
    setSelectedCotizacion(null);
    setIsDialogOpen(true);
  };

  const handleEdit = (item: CotizacionDolar) => {
    setSelectedCotizacion(item);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (item: CotizacionDolar) => {
    setCotizacionToDelete(item);
    setIsAlertDialogOpen(true);
  };

  const handleDelete = async () => {
    if (cotizacionToDelete && cotizacionToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            await deleteDoc(doc(db, "cotizacionDolar", cotizacionToDelete.id));
            toast({
                title: "Éxito",
                description: `La cotización ha sido eliminada.`,
            });
            await fetchCotizaciones();
        } catch (error) {
            console.error("Error deleting cotizacion: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar la cotización.",
                variant: "destructive",
            });
        } finally {
            setCotizacionToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSave = async (data: Omit<CotizacionDolar, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedCotizacion && selectedCotizacion.id) {
        const itemDoc = doc(db, "cotizacionDolar", selectedCotizacion.id);
        await updateDoc(itemDoc, { ...data });
        toast({
            title: "Éxito",
            description: `La cotización ha sido actualizada.`,
        });
      } else {
        await addDoc(collection(db, "cotizacionDolar"), data);
         toast({
            title: "Éxito",
            description: `La cotización ha sido creada.`,
        });
      }
      await fetchCotizaciones();
    } catch (error) {
      console.error("Error saving cotizacion: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar la cotización.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text("Cotización del Dólar", 14, 16);
    (doc as any).autoTable({
      head: [['Fecha', 'Valor Venta (BNA)']],
      body: [...cotizaciones].sort((a,b) => a.fecha.getTime() - b.fecha.getTime()).map(c => [
        format(c.fecha, 'dd/MM/yyyy'),
        c.valor.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })
      ]),
      startY: 20,
    });
    doc.save('cotizacion-dolar.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      [...cotizaciones].sort((a,b) => a.fecha.getTime() - b.fecha.getTime()).map(c => ({
        'Fecha': format(c.fecha, 'dd/MM/yyyy'),
        'Valor Venta (BNA)': c.valor,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Cotizacion Dolar');
    XLSX.writeFile(workbook, 'cotizacion-dolar.xlsx');
  };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Cotización del Dólar</h1>
          <p className="text-muted-foreground">Gestiona el tipo de cambio diario aquí.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={cotizaciones.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={cotizaciones.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAdd}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Cotización
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead className="text-right">Valor Venta (BNA)</TableHead>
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
            ) : cotizaciones.length > 0 ? (
              cotizaciones.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">{format(item.fecha, 'dd/MM/yyyy')}</TableCell>
                  <TableCell className="text-right font-mono">{item.valor.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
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
                            <h3 className="text-lg font-semibold">No se encontraron cotizaciones</h3>
                            <p className="text-muted-foreground">Puedes empezar creando una nueva.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <CotizacionDolarFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSave}
        cotizacion={selectedCotizacion}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente la cotización.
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
