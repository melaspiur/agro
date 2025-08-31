
"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  collection,
  getDocs,
  query,
  where
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { FileText, FileDown, ServerCrash } from "lucide-react";
import type { OrdenProduccion } from "@/components/orden-produccion-form-dialog";
import Loader from "@/components/loader";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";
import { Lote } from "@/components/lote-form-dialog";
import { TipoProduccion } from "@/components/tipo-produccion-form-dialog";
import { Campo } from "@/components/campo-form-dialog";
import { useToast } from "@/hooks/use-toast";
import { fetchDocsInBatches } from "@/lib/utils";
import { OpDetalleDialog } from "@/components/op-detalle-dialog";

type ReportData = OrdenProduccion & {
    costoTotal: number;
}


export default function ListadoOpEnCursoPage() {
  const [ordenes, setOrdenes] = useState<ReportData[]>([]);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();
  const [selectedOp, setSelectedOp] = useState<ReportData | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  
  const formatCurrency = (value: number) => {
    return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
  }

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [lotesSnap, tiposSnap, camposSnap] = await Promise.all([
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

      const ordenesQuery = query(collection(db, "ordenesProduccion"), where("estado", "==", "En Curso"));
      const ordenesSnap = await getDocs(ordenesQuery);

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
      
      if (ordenesList.length === 0) {
        setOrdenes([]);
        setLoading(false);
        return;
      }

      const opIds = ordenesList.map(op => op.id!);
      const movsSnap = await fetchDocsInBatches(opIds, "MovimientoCostoOP", "ordenProduccionId");
      
      const costosMap = new Map<string, number>();
      movsSnap.forEach(doc => {
          const mov = doc.data();
          const costo = (mov.cantidad || 0) * (mov.costoUnitario || 0);
          costosMap.set(mov.ordenProduccionId, (costosMap.get(mov.ordenProduccionId) || 0) + costo);
      });

      const finalData = ordenesList.map(op => ({
          ...op,
          costoTotal: costosMap.get(op.id!) || 0,
      })).sort((a,b) => a.numero - b.numero);


      setOrdenes(finalData);

    } catch (error: any) {
      console.error("Error fetching data: ", error);
      toast({
        title: "Error de Carga",
        description: `No se pudieron cargar las órdenes de producción. Error: ${error.message}`,
        variant: "destructive",
        duration: 9000
      });
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape' });
    doc.text("Listado de Órdenes de Producción en Curso", 14, 16);
    (doc as any).autoTable({
      head: [['N°', 'Descripción', 'Campaña', 'Lote / Campo', 'Tipo', 'Superficie (Has.)', 'Estado', 'Costo Total']],
      body: sortedOrdenes.map(o => [
        o.numero,
        o.descripcion,
        o.campana,
        o.loteNombre,
        o.tipoProduccionNombre,
        o.superficie.toLocaleString('es-AR'),
        o.estado,
        formatCurrency(o.costoTotal)
      ]),
      startY: 20,
    });
    doc.save('listado-op-en-curso.pdf');
  };

  const handleExportExcel = () => {
    const worksheet = XLSX.utils.json_to_sheet(
      sortedOrdenes.map(o => ({
        'Número': o.numero,
        'Descripción': o.descripcion,
        'Campaña': o.campana,
        'Lote / Campo': o.loteNombre,
        'Tipo': o.tipoProduccionNombre,
        'Superficie (Has.)': o.superficie,
        'Estado': o.estado,
        'Costo Total': o.costoTotal,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'OP en Curso');
    XLSX.writeFile(workbook, 'listado-op-en-curso.xlsx');
  };
  
  const handleDoubleClick = (orden: ReportData) => {
    setSelectedOp(orden);
    setIsDetailOpen(true);
  };
  
  const sortedOrdenes = [...ordenes].sort((a, b) => a.numero - b.numero);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Listado de Órdenes de Producción en Curso</h1>
          <p className="text-muted-foreground">Aquí se muestran todas las órdenes de producción con estado "En Curso".</p>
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
              <TableHead>Tipo</TableHead>
              <TableHead>Superficie (Has.)</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Costo Total</TableHead>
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
                <TableRow key={orden.id} onDoubleClick={() => handleDoubleClick(orden)} className="cursor-pointer">
                  <TableCell className="font-medium">{orden.numero}</TableCell>
                  <TableCell>{orden.descripcion}</TableCell>
                  <TableCell>{orden.campana}</TableCell>
                  <TableCell>{orden.loteNombre}</TableCell>
                  <TableCell>{orden.tipoProduccionNombre}</TableCell>
                  <TableCell>{orden.superficie.toLocaleString('es-AR')}</TableCell>
                  <TableCell>{orden.estado}</TableCell>
                  <TableCell className="text-right font-mono font-bold">{formatCurrency(orden.costoTotal)}</TableCell>
                </TableRow>
              ))
            ) : (
                 <TableRow>
                    <TableCell colSpan={8} className="text-center h-48">
                        <div className="flex flex-col items-center gap-4">
                            <ServerCrash className="w-16 h-16 text-muted-foreground" />
                            <h3 className="text-lg font-semibold">No se encontraron órdenes en curso</h3>
                            <p className="text-muted-foreground">Actualmente no hay órdenes de producción activas.</p>
                        </div>
                    </TableCell>
                </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {selectedOp && (
        <OpDetalleDialog
          open={isDetailOpen}
          onOpenChange={setIsDetailOpen}
          orden={selectedOp}
        />
      )}
    </div>
  );
}
