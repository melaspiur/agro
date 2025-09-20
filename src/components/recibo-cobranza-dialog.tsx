
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { doc, getDoc, collection, query, where, getDocs, Timestamp } from "firebase/firestore";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { format } from "date-fns";

import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import Loader from "@/components/loader";
import { useToast } from "@/hooks/use-toast";
import { FileText } from "lucide-react";
import type { Cliente } from "./cliente-form-dialog";

type ReciboCobranza = {
    id: string;
    numero: number;
    fecha: Timestamp;
    clienteId: string;
    clienteNombre?: string;
    clienteCuit?: string; 
    total: number;
};

type DetalleCobranza = {
    id: string;
    medioFinancieroId: string;
    medioFinancieroNombre: string;
    importe: number;
    chequeNumero?: string;
};

type RetencionCobranza = {
    id: string;
    retencionId: string;
    retencionNombre: string;
    importe: number;
};

type DatosEmpresa = {
    nombre?: string;
    cuit?: string;
    domicilio?: string;
    localidad?: string;
    provincia?: string;
};

interface ReciboCobranzaDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recibo: ReciboCobranza | null;
}

export function ReciboCobranzaDialog({ open, onOpenChange, recibo }: ReciboCobranzaDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [loading, setLoading] = useState(true);
  const [detalles, setDetalles] = useState<DetalleCobranza[]>([]);
  const [retenciones, setRetenciones] = useState<RetencionCobranza[]>([]);
  const [datosEmpresa, setDatosEmpresa] = useState<DatosEmpresa | null>(null);

  const fetchData = useCallback(async () => {
    if (!company || !recibo) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const [detallesSnap, retencionesSnap, mediosSnap, empresaSnap] = await Promise.all([
        getDocs(query(collection(db, "DetalleCobranza"), where("cobranzaId", "==", recibo.id))),
        getDocs(query(collection(db, "RetencionesCobranza"), where("cobranzaId", "==", recibo.id))),
        getDocs(collection(db, "mediosFinancieros")),
        getDoc(doc(db, "configuracion", "datosEmpresa")),
      ]);
      
      const mediosMap = new Map(mediosSnap.docs.map(doc => [doc.id, doc.data().nombre]));

      setDetalles(detallesSnap.docs.map(doc => {
          const data = doc.data();
          return {
              id: doc.id,
              medioFinancieroId: data.medioFinancieroId,
              medioFinancieroNombre: mediosMap.get(data.medioFinancieroId) || 'Desconocido',
              importe: data.importe,
              chequeNumero: data.chequeNumero,
          }
      }));
      
      setRetenciones(retencionesSnap.docs.map(doc => ({id: doc.id, ...doc.data()} as RetencionCobranza) ));

      if(empresaSnap.exists()) {
        setDatosEmpresa(empresaSnap.data() as DatosEmpresa);
      }

    } catch (error) {
      console.error("Error fetching receipt details: ", error);
      toast({ title: "Error", description: "No se pudieron cargar los detalles del recibo.", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [company, recibo, toast]);

  useEffect(() => {
    if (open && recibo) {
      fetchData();
    }
  }, [open, recibo, fetchData]);
  
  const handleGeneratePDF = () => {
    if (!recibo || !datosEmpresa) return;

    const doc = new jsPDF();
    const fechaEmision = format(recibo.fecha.toDate(), 'dd/MM/yyyy');
    const numeroRecibo = String(recibo.numero).padStart(8, '0');

    doc.setFontSize(16);
    doc.text(`Recibo de Cobranza`, 105, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`Fecha: ${fechaEmision}`, 190, 20, { align: 'right' });
    doc.text(`Comprobante Nro: ${numeroRecibo}`, 190, 25, { align: 'right' });
    doc.setLineWidth(0.5);
    doc.line(14, 30, 196, 30);

    doc.setFontSize(12);
    doc.text("Datos del Emisor", 14, 40);
    doc.setFontSize(10);
    doc.text(`Razón Social: ${datosEmpresa.nombre || ''}`, 14, 48);
    doc.text(`CUIT: ${datosEmpresa.cuit || ''}`, 14, 53);
    doc.text(`Domicilio: ${datosEmpresa.domicilio || ''} - ${datosEmpresa.localidad || ''}`, 14, 58);

    doc.setFontSize(12);
    doc.text("Datos del Cliente", 105, 40);
    doc.setFontSize(10);
    doc.text(`Razón Social: ${recibo.clienteNombre || ''}`, 105, 48);
    doc.text(`CUIT: ${recibo.clienteCuit || ''}`, 105, 53);
    
    doc.line(14, 65, 196, 65);

    doc.setFontSize(12);
    doc.text("Detalle de la Cobranza", 14, 75);
    
    let tableBody = [
        ...detalles.map(d => [
            d.medioFinancieroNombre + (d.chequeNumero ? ` - Ch.N° ${d.chequeNumero}` : ''),
            d.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })
        ]),
        ...retenciones.map(r => [
            r.retencionNombre,
            r.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })
        ])
    ];

    (doc as any).autoTable({
        head: [['Forma de Pago / Concepto', 'Importe']],
        body: tableBody,
        startY: 80,
        theme: 'grid',
        foot: [['TOTAL RECIBO', recibo.total.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })]],
        footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' }
    });

    doc.save(`recibo-cobranza-${numeroRecibo}.pdf`);
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Consulta de Recibo de Cobranza N° {String(recibo?.numero).padStart(8, '0')}</DialogTitle>
           <DialogDescription>
             Recibido de {recibo?.clienteNombre} el {recibo?.fecha ? format(recibo.fecha.toDate(), 'dd/MM/yyyy') : ''}
          </DialogDescription>
        </DialogHeader>
        {loading ? <Loader /> : (
            <div className="space-y-4">
                <div>
                    <h3 className="font-semibold mb-2">Instrumentos de Cobro</h3>
                    <Table>
                        <TableHeader><TableRow><TableHead>Medio</TableHead><TableHead className="text-right">Importe</TableHead></TableRow></TableHeader>
                        <TableBody>
                            {detalles.map(d => (
                                <TableRow key={d.id}>
                                    <TableCell>{d.medioFinancieroNombre}{d.chequeNumero && ` - Ch.N° ${d.chequeNumero}`}</TableCell>
                                    <TableCell className="text-right">{d.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
                 {retenciones.length > 0 && (
                     <div>
                        <h3 className="font-semibold mb-2">Retenciones Sufridas</h3>
                        <Table>
                            <TableHeader><TableRow><TableHead>Tipo</TableHead><TableHead className="text-right">Importe</TableHead></TableRow></TableHeader>
                            <TableBody>
                                {retenciones.map(r => (
                                    <TableRow key={r.id}>
                                        <TableCell>{r.retencionNombre}</TableCell>
                                        <TableCell className="text-right">{r.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                 )}
                 <div className="flex justify-end font-bold text-lg pt-4 border-t">
                    TOTAL RECIBO: {recibo?.total.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
                 </div>
            </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={handleGeneratePDF} disabled={loading}>
            <FileText className="mr-2 h-4 w-4"/>Imprimir Recibo
          </Button>
          <Button onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
