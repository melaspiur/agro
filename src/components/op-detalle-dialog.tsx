
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp, writeBatch, doc, deleteDoc } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import Loader from "@/components/loader";
import { format } from "date-fns";
import { OrdenProduccion } from "./orden-produccion-form-dialog";
import { MovimientoCostoOP } from "./movimiento-costo-op-form-dialog";
import { FileDown, FileText, Trash2 } from "lucide-react";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useToast } from "@/hooks/use-toast";

interface OpDetalleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orden: (OrdenProduccion & { id: string });
}

export function OpDetalleDialog({ open, onOpenChange, orden }: OpDetalleDialogProps) {
  const [movimientos, setMovimientos] = useState<MovimientoCostoOP[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [movimientoToDelete, setMovimientoToDelete] = useState<MovimientoCostoOP | null>(null);
  const { company } = useCompany();
  const { toast } = useToast();

  const fetchMovimientos = useCallback(async () => {
    if (!orden.id || !company) return;
    setLoading(true);
    try {
      const { db } = getFirebaseInstances(company);
      const q = query(collection(db, "MovimientoCostoOP"), where("ordenProduccionId", "==", orden.id));
      const snap = await getDocs(q);
      const movs = snap.docs.map(d => ({ id: d.id, ...d.data() } as MovimientoCostoOP));
      setMovimientos(movs.sort((a, b) => a.fecha.toMillis() - b.fecha.toMillis()));
    } catch (error) {
      console.error("Error fetching movements:", error);
    } finally {
      setLoading(false);
    }
  }, [orden.id, company]);

  useEffect(() => {
    if (open) {
      fetchMovimientos();
    }
  }, [open, fetchMovimientos]);
  
  const handleDelete = async () => {
    if (!movimientoToDelete || !company) return;
    setIsDeleting(true);
    const { db } = getFirebaseInstances(company);
    try {
        const batch = writeBatch(db);
        
        // 1. Delete the MovimientoCostoOP document
        const movRef = doc(db, "MovimientoCostoOP", movimientoToDelete.id!);
        batch.delete(movRef);
        
        // 2. If there's a linked consumption document, find the specific detail and delete it.
        // This correctly reverts the stock for THIS item only.
        if (movimientoToDelete.comprobanteId && movimientoToDelete.articuloId) {
            const detalleVentaQuery = query(
                collection(db, "DetalleVenta"), 
                where("ventaId", "==", movimientoToDelete.comprobanteId),
                where("articuloId", "==", movimientoToDelete.articuloId)
                // Note: This assumes one article per consumption. If multiple lines for the same article
                // exist in one consumption, this might need refinement. For now, this is safer.
            );
            
            const detalleVentaSnap = await getDocs(detalleVentaQuery);

            if (!detalleVentaSnap.empty) {
                 // Assuming there is only one matching detail line per assignment.
                 const detalleDocToDelete = detalleVentaSnap.docs[0];
                 batch.delete(detalleDocToDelete.ref);
            } else {
                 console.warn(`Could not find DetalleVenta to delete for MovimientoCostoOP ${movimientoToDelete.id}`);
            }
        }
        
        await batch.commit();

        toast({ title: "Éxito", description: "La asignación ha sido eliminada y el stock revertido (si correspondía)." });
        setMovimientoToDelete(null);
        fetchMovimientos(); // Re-fetch the list

    } catch (error: any) {
        toast({ title: "Error", description: `No se pudo eliminar la asignación. ${error.message}`, variant: "destructive" });
    } finally {
        setIsDeleting(false);
    }
  };

  const costoTotal = movimientos.reduce((sum, mov) => sum + ((mov.cantidad || 0) * (mov.costoUnitario || 0)), 0);

  const formatCurrency = (value: number) => {
    return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text(`Detalle de OP N° ${orden.numero} - ${orden.descripcion}`, 14, 16);
    
    (doc as any).autoTable({
        head: [['Fecha', 'Concepto', 'Artículo', 'Cantidad', 'Costo Unitario', 'Costo Total']],
        body: movimientos.map(mov => [
            format(mov.fecha.toDate(), 'dd/MM/yyyy'),
            mov.concepto,
            mov.articuloNombre,
            (mov.cantidad || 0).toLocaleString('es-AR'),
            formatCurrency(mov.costoUnitario || 0),
            formatCurrency((mov.cantidad || 0) * (mov.costoUnitario || 0))
        ]),
        foot: [['', '', '', '', 'TOTAL', formatCurrency(costoTotal)]],
        startY: 30,
        styles: { fontSize: 8 },
        footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' }
    });

    doc.save(`detalle-op-${orden.numero}.pdf`);
  };
  
  const handleExportExcel = () => {
    const dataToExport = movimientos.map(mov => ({
        'Fecha': format(mov.fecha.toDate(), 'dd/MM/yyyy'),
        'Concepto': mov.concepto,
        'Artículo': mov.articuloNombre,
        'Cantidad': mov.cantidad || 0,
        'Costo Unitario': mov.costoUnitario || 0,
        'Costo Total': (mov.cantidad || 0) * (mov.costoUnitario || 0)
    }));

    dataToExport.push({
        'Fecha': '',
        'Concepto': '',
        'Artículo': '',
        'Cantidad': '',
        'Costo Unitario': 'TOTAL',
        'Costo Total': costoTotal,
    });
    
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Detalle OP');
    XLSX.writeFile(workbook, `detalle-op-${orden.numero}.xlsx`);
  };

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Detalle de Orden de Producción N° {orden.numero}</DialogTitle>
          <DialogDescription>{orden.descripcion}</DialogDescription>
        </DialogHeader>
        <div className="flex-grow overflow-y-auto pr-4 -mr-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm mb-4 border-b pb-4">
                <div><span className="font-semibold">Campaña:</span> {orden.campana}</div>
                <div><span className="font-semibold">Lote:</span> {orden.loteNombre}</div>
                <div><span className="font-semibold">Tipo:</span> {orden.tipoProduccionNombre}</div>
                <div><span className="font-semibold">Superficie:</span> {orden.superficie.toLocaleString('es-AR')} ha</div>
                <div><span className="font-semibold">Inicio:</span> {format(orden.fechaInicio, 'dd/MM/yyyy')}</div>
                <div><span className="font-semibold">Cierre:</span> {format(orden.fechaCierre, 'dd/MM/yyyy')}</div>
                <div><span className="font-semibold">Estado:</span> {orden.estado}</div>
            </div>
            {loading ? <Loader /> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Concepto</TableHead>
                  <TableHead>Artículo</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">Costo Unit.</TableHead>
                  <TableHead className="text-right">Costo Total</TableHead>
                  <TableHead className="w-[50px]"><span className="sr-only">Acciones</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {movimientos.length > 0 ? (
                  movimientos.map(mov => (
                    <TableRow key={mov.id}>
                      <TableCell>{format(mov.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                      <TableCell>{mov.concepto}</TableCell>
                      <TableCell>{mov.articuloNombre}</TableCell>
                      <TableCell className="text-right">{(mov.cantidad || 0).toLocaleString('es-AR')}</TableCell>
                      <TableCell className="text-right font-mono">{formatCurrency(mov.costoUnitario || 0)}</TableCell>
                      <TableCell className="text-right font-mono font-bold">{formatCurrency((mov.cantidad || 0) * (mov.costoUnitario || 0))}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" onClick={() => setMovimientoToDelete(mov)}>
                            <Trash2 className="h-4 w-4 text-destructive"/>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={7} className="h-24 text-center">No hay movimientos asignados a esta orden.</TableCell>
                  </TableRow>
                )}
              </TableBody>
               <TableFooter>
                    <TableRow>
                        <TableCell colSpan={5} className="text-right font-bold text-lg">COSTO TOTAL ACUMULADO</TableCell>
                        <TableCell className="text-right font-bold text-lg font-mono">{formatCurrency(costoTotal)}</TableCell>
                        <TableCell></TableCell>
                    </TableRow>
                </TableFooter>
            </Table>
            )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleExportPDF} disabled={movimientos.length === 0}><FileText className="mr-2 h-4 w-4"/>Exportar a PDF</Button>
          <Button variant="outline" onClick={handleExportExcel} disabled={movimientos.length === 0}><FileDown className="mr-2 h-4 w-4"/>Exportar a Excel</Button>
          <Button onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
     <AlertDialog open={!!movimientoToDelete} onOpenChange={(open) => !open && setMovimientoToDelete(null)}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>¿Confirmar Eliminación?</AlertDialogTitle>
                <AlertDialogDescription>
                    Esta acción no se puede deshacer. Se eliminará la imputación de costo y se revertirá la salida de stock del artículo "{movimientoToDelete?.articuloNombre}".
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90" loading={isDeleting}>
                    Eliminar
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
    </>
  );
}
