
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import Loader from "@/components/loader";
import { format } from "date-fns";
import { OrdenProduccion } from "./orden-produccion-form-dialog";
import { MovimientoCostoOP } from "./movimiento-costo-op-form-dialog";
import { FileDown, FileText } from "lucide-react";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';

type CotizacionDolar = {
    fecha: Timestamp;
    valor: number;
}

interface OpDetalleUsdDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orden: (OrdenProduccion & { id: string });
  cotizaciones: CotizacionDolar[];
}

export function OpDetalleUsdDialog({ open, onOpenChange, orden, cotizaciones }: OpDetalleUsdDialogProps) {
  const [movimientos, setMovimientos] = useState<(MovimientoCostoOP & { costoUsd: number })[]>([]);
  const [loading, setLoading] = useState(true);
  const { company } = useCompany();

  const getCotizacion = useCallback((fechaMovimiento: Date): number => {
    const cotizacionDelDia = cotizaciones.find(c => format(c.fecha.toDate(), 'yyyy-MM-dd') === format(fechaMovimiento, 'yyyy-MM-dd'));
    if (cotizacionDelDia) {
      return cotizacionDelDia.valor;
    }
    const cotizacionesAnteriores = cotizaciones.filter(c => c.fecha.toDate() < fechaMovimiento);
    if(cotizacionesAnteriores.length > 0) {
      return cotizacionesAnteriores[0].valor; 
    }
    return 1;
  }, [cotizaciones]);

  const fetchMovimientos = useCallback(async () => {
    if (!orden.id || !company) return;
    setLoading(true);
    try {
      const { db } = getFirebaseInstances(company);
      const q = query(collection(db, "MovimientoCostoOP"), where("ordenProduccionId", "==", orden.id));
      const snap = await getDocs(q);
      const movs = snap.docs.map(d => {
          const data = d.data() as MovimientoCostoOP;
          const fechaMov = data.fecha.toDate();
          const cotizacion = getCotizacion(fechaMov);
          const costoTotalArs = (data.cantidad || 0) * (data.costoUnitario || 0);
          return { 
              id: d.id, 
              ...data,
              costoUsd: costoTotalArs / cotizacion
            }
      });
      setMovimientos(movs.sort((a, b) => a.fecha.toMillis() - b.fecha.toMillis()));
    } catch (error) {
      console.error("Error fetching movements:", error);
    } finally {
      setLoading(false);
    }
  }, [orden.id, company, getCotizacion]);

  useEffect(() => {
    if (open) {
      fetchMovimientos();
    }
  }, [open, fetchMovimientos]);

  const costoTotalUsd = movimientos.reduce((sum, mov) => sum + mov.costoUsd, 0);

  const formatCurrency = (value: number) => {
    return value.toLocaleString('es-AR', { style: 'currency', currency: 'USD' });
  };
  
  const handleExportPDF = () => {
    const doc = new jsPDF();
    doc.text(`Detalle de OP N° ${orden.numero} - ${orden.descripcion} (en u$s)`, 14, 16);
    
    (doc as any).autoTable({
        head: [['Fecha', 'Concepto', 'Artículo', 'Cantidad', 'Costo Total (u$s)']],
        body: movimientos.map(mov => [
            format(mov.fecha.toDate(), 'dd/MM/yyyy'),
            mov.concepto,
            mov.articuloNombre,
            (mov.cantidad || 0).toLocaleString('es-AR'),
            formatCurrency(mov.costoUsd)
        ]),
        foot: [['', '', '', 'TOTAL', formatCurrency(costoTotalUsd)]],
        startY: 30,
        styles: { fontSize: 8 },
        footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' }
    });

    doc.save(`detalle-op-usd-${orden.numero}.pdf`);
  };
  
  const handleExportExcel = () => {
    const dataToExport = movimientos.map(mov => ({
        'Fecha': format(mov.fecha.toDate(), 'dd/MM/yyyy'),
        'Concepto': mov.concepto,
        'Artículo': mov.articuloNombre,
        'Cantidad': mov.cantidad || 0,
        'Costo Total (u$s)': mov.costoUsd
    }));

    dataToExport.push({
        'Fecha': '',
        'Concepto': '',
        'Artículo': 'TOTAL',
        'Cantidad': '',
        'Costo Total (u$s)': costoTotalUsd,
    });
    
    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Detalle OP u$s');
    XLSX.writeFile(workbook, `detalle-op-usd-${orden.numero}.xlsx`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Detalle de Orden de Producción N° {orden.numero} (en u$s)</DialogTitle>
          <DialogDescription>{orden.descripcion}</DialogDescription>
        </DialogHeader>
        <div className="flex-grow overflow-y-auto pr-4 -mr-4">
             <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm mb-4 border-b pb-4">
                <div><span className="font-semibold">Campaña:</span> {orden.campana}</div>
                <div><span className="font-semibold">Lote:</span> {orden.loteNombre}</div>
                <div><span className="font-semibold">Tipo:</span> {orden.tipoProduccionNombre}</div>
                <div><span className="font-semibold">Superficie:</span> {orden.superficie.toLocaleString('es-AR')} ha</div>
            </div>
            {loading ? <Loader /> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Concepto</TableHead>
                  <TableHead>Artículo</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">Costo Total (u$s)</TableHead>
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
                      <TableCell className="text-right font-mono font-bold">{formatCurrency(mov.costoUsd)}</TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center">No hay movimientos asignados a esta orden.</TableCell>
                  </TableRow>
                )}
              </TableBody>
               <TableFooter>
                    <TableRow>
                        <TableCell colSpan={4} className="text-right font-bold text-lg">COSTO TOTAL (u$s)</TableCell>
                        <TableCell className="text-right font-bold text-lg font-mono">{formatCurrency(costoTotalUsd)}</TableCell>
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
  );
}
