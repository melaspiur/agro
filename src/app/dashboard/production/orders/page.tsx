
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
  where,
  writeBatch,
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
import { OrdenProduccionFormDialog, OrdenProduccion } from "@/components/orden-produccion-form-dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";
import { Lote } from "@/components/lote-form-dialog";
import { TipoProduccion } from "@/components/tipo-produccion-form-dialog";
import { Campo } from "@/components/campo-form-dialog";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { fetchDocsInBatches } from "@/lib/utils";
import { documentId } from "firebase/firestore";


export default function ProductionOrdersPage() {
  const [ordenes, setOrdenes] = useState<OrdenProduccion[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAlertDialogOpen, setIsAlertDialogOpen] = useState(false);
  const [selectedOrden, setSelectedOrden] = useState<OrdenProduccion | null>(null);
  const [ordenToDelete, setOrdenToDelete] = useState<OrdenProduccion | null>(null);
  const { toast } = useToast();
  const { company } = useCompany();

  const fetchData = useCallback(async () => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    setLoading(true);
    try {
      const [ordenesSnap, lotesSnap, tiposSnap, camposSnap] = await Promise.all([
          getDocs(collection(db, "ordenesProduccion")),
          getDocs(collection(db, "lotes")),
          getDocs(collection(db, "tiposProduccion")),
          getDocs(collection(db, "campos")),
      ]);
      
      const camposMap = new Map(camposSnap.docs.map(doc => [doc.id, (doc.data() as Campo).nombre]));
      
      const lotesData = new Map(lotesSnap.docs.map(doc => {
          const lote = doc.data() as Lote;
          const campoNombre = camposMap.get(lote.campoId) || "N/A";
          return [doc.id, `${lote.descripcion} (${campoNombre})`];
      }));
      
      const tiposData = new Map(tiposSnap.docs.map(doc => [doc.id, (doc.data() as TipoProduccion).nombre]));

      const ordenesList = ordenesSnap.docs.map(doc => {
          const data = doc.data() as OrdenProduccion;
          return { 
              id: doc.id,
              ...data,
              loteNombre: lotesData.get(data.loteId) || "N/A",
              tipoProduccionNombre: tiposData.get(data.tipoProduccionId) || "N/A",
              fechaInicio: data.fechaInicio.toDate(),
              fechaCierre: data.fechaCierre.toDate(),
          }
      });
      setOrdenes(ordenesList);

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

  const handleAddOrden = () => {
    setSelectedOrden(null);
    setIsDialogOpen(true);
  };

  const handleEditOrden = (orden: OrdenProduccion) => {
    setSelectedOrden(orden);
    setIsDialogOpen(true);
  };
  
  const openDeleteConfirm = (orden: OrdenProduccion) => {
    setOrdenToDelete(orden);
    setIsAlertDialogOpen(true);
  };

  const handleDeleteOrden = async () => {
    if (ordenToDelete && ordenToDelete.id && company) {
        const { db } = getFirebaseInstances(company);
        try {
            const batch = writeBatch(db);
            const opId = ordenToDelete.id;

            // 1. Find all cost movements for the OP
            const movsQuery = query(collection(db, "MovimientoCostoOP"), where("ordenProduccionId", "==", opId));
            const movsSnap = await getDocs(movsQuery);
            
            const comprobanteIds = [...new Set(movsSnap.docs.map(doc => doc.data().comprobanteId).filter(Boolean))];

            // 2. If there are related consumption vouchers, find all their details
            if (comprobanteIds.length > 0) {
                const detallesDocs = await fetchDocsInBatches(comprobanteIds, "DetalleVenta", "ventaId", db);
                
                // Delete consumption details
                detallesDocs.forEach(doc => batch.delete(doc.ref));

                // Delete consumption vouchers themselves
                const comprobantesDocs = await fetchDocsInBatches(comprobanteIds, "ComprobanteVenta", documentId(), db);
                comprobantesDocs.forEach(doc => batch.delete(doc.ref));
            }

            // 3. Delete cost movements
            movsSnap.forEach(doc => batch.delete(doc.ref));

            // 4. Delete the OP itself
            batch.delete(doc(db, "ordenesProduccion", opId));

            await batch.commit();

            toast({
                title: "Éxito",
                description: `La orden de producción N° ${ordenToDelete.numero} y todos sus movimientos asociados han sido eliminados.`,
            });
            await fetchData();
        } catch (error) {
            console.error("Error deleting orden: ", error);
            toast({
                title: "Error",
                description: "No se pudo eliminar la orden.",
                variant: "destructive",
            });
        } finally {
            setOrdenToDelete(null);
        }
    }
    setIsAlertDialogOpen(false);
  };

  const handleSaveOrden = async (ordenData: Omit<OrdenProduccion, 'id'>) => {
    if (!company) return;
    const { db } = getFirebaseInstances(company);
    try {
      if (selectedOrden && selectedOrden.id) {
        const ordenDoc = doc(db, "ordenesProduccion", selectedOrden.id);
        await updateDoc(ordenDoc, { ...ordenData });
        toast({
            title: "Éxito",
            description: `La orden de producción N° ${ordenData.numero} ha sido actualizada.`,
        });
      } else {
        await addDoc(collection(db, "ordenesProduccion"), {...ordenData, costoTotalAcumulado: 0, produccionTotalObtenida: 0});
         toast({
            title: "Éxito",
            description: `La orden de producción N° ${ordenData.numero} ha sido creada.`,
        });
      }
      await fetchData();
    } catch (error) {
      console.error("Error saving orden: ", error);
       toast({
        title: "Error",
        description: "No se pudo guardar la orden de producción.",
        variant: "destructive",
      });
    } finally {
        setIsDialogOpen(false);
    }
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.text("Listado de Órdenes de Producción", 14, 16);
    (doc as any).autoTable({
      head: [['N°', 'Descripción', 'Campaña', 'Lote / Campo', 'Cultivo', 'Superficie', 'F. Inicio', 'F. Cierre', 'Estado']],
      body: sortedOrdenes.map(o => [
        o.numero,
        o.descripcion,
        o.campana,
        o.loteNombre,
        o.tipoProduccionNombre,
        o.superficie.toLocaleString('es-AR'),
        format(o.fechaInicio, 'dd/MM/yyyy'),
        format(o.fechaCierre, 'dd/MM/yyyy'),
        o.estado,
      ]),
      startY: 20,
    });
    doc.save('ordenes-produccion.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedOrdenes.map(o => ({
        'Número': o.numero,
        'Descripción': o.descripcion,
        'Campaña': o.campana,
        'Lote / Campo': o.loteNombre,
        'Cultivo': o.tipoProduccionNombre,
        'Superficie (ha)': o.superficie,
        'Fecha Inicio': format(o.fechaInicio, 'dd/MM/yyyy'),
        'Fecha Cierre': format(o.fechaCierre, 'dd/MM/yyyy'),
        'Estado': o.estado,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Ordenes de Produccion');
    XLSX.writeFile(workbook, 'ordenes-produccion.xlsx');
  };
  
  const sortedOrdenes = [...ordenes].sort((a, b) => a.numero - b.numero);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Órdenes de Producción</h1>
          <p className="text-muted-foreground">Gestiona tus órdenes de producción por cultivo, lote y campaña.</p>
        </div>
        <div className="flex gap-2">
            <Button onClick={handleExportPDF} variant="outline" disabled={ordenes.length === 0}>
                <FileText className="mr-2 h-4 w-4" />
                Exportar a PDF
            </Button>
            <Button onClick={handleExportExcel} variant="outline" disabled={ordenes.length === 0}>
                <FileDown className="mr-2 h-4 w-4" />
                Exportar a Excel
            </Button>
            <Button onClick={handleAddOrden}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Agregar Orden
            </Button>
        </div>
      </div>

      <div className="rounded-lg border shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>N°</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead>Campaña</TableHead>
              <TableHead>Lote / Campo</TableHead>
              <TableHead>Cultivo</TableHead>
              <TableHead>Superficie (ha)</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>
                <span className="sr-only">Acciones</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
                <TableRow>
                    <TableCell colSpan={8}>
                        <div className="flex justify-center py-8">
                             <Loader className="h-auto"/>
                        </div>
                    </TableCell>
                </TableRow>
            ) : sortedOrdenes.length > 0 ? (
              sortedOrdenes.map((orden) => (
                <TableRow key={orden.id}>
                  <TableCell className="font-medium">{orden.numero}</TableCell>
                  <TableCell>{orden.descripcion}</TableCell>
                  <TableCell>{orden.campana}</TableCell>
                  <TableCell>{orden.loteNombre}</TableCell>
                  <TableCell>{orden.tipoProduccionNombre}</TableCell>
                  <TableCell>{orden.superficie.toLocaleString('es-AR')}</TableCell>
                  <TableCell>{orden.estado}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="h-8 w-8 p-0">
                          <span className="sr-only">Abrir menú</span>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditOrden(orden)}>
                          Editar
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openDeleteConfirm(orden)} className="text-destructive focus:text-destructive">
                          Eliminar
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
                 <TableRow>
                    <TableCell colSpan={8} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron órdenes de producción</h3>
                            <p className="text-muted-foreground">Puedes empezar creando una nueva.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
       <OrdenProduccionFormDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        onSave={handleSaveOrden}
        orden={selectedOrden}
        existingNumbers={ordenes.map(o => o.numero)}
      />
      <AlertDialog open={isAlertDialogOpen} onOpenChange={setIsAlertDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Estás seguro?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Esto eliminará permanentemente la orden de producción N° {ordenToDelete?.numero} y todos sus movimientos de costos y de inventario asociados.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteOrden} className="bg-destructive hover:bg-destructive/90">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
