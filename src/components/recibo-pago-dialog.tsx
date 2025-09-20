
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
import type { Proveedor } from "./proveedor-form-dialog";
import { RetencionGanancias } from "./retencion-ganancias-form-dialog";

type ReciboPago = {
    id: string;
    numero: number;
    fecha: Timestamp;
    proveedorId: string;
    proveedorNombre?: string;
    proveedorCuit?: string; 
    total: number;
};

type DetallePago = {
    id: string;
    medioFinancieroId: string;
    medioFinancieroNombre: string;
    importe: number;
    chequeNumero?: string;
    banco?: string;
};

type RetencionPago = {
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

interface ReciboPagoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recibo: ReciboPago | null;
}

export function ReciboPagoDialog({ open, onOpenChange, recibo }: ReciboPagoDialogProps) {
  const { toast } = useToast();
  const { company } = useCompany();
  const [loading, setLoading] = useState(true);
  const [detalles, setDetalles] = useState<DetallePago[]>([]);
  const [retenciones, setRetenciones] = useState<RetencionPago[]>([]);
  const [datosEmpresa, setDatosEmpresa] = useState<DatosEmpresa | null>(null);
  const [proveedor, setProveedor] = useState<Proveedor | null>(null);
  const [retencionesGananciasData, setRetencionesGananciasData] = useState<RetencionGanancias[]>([]);

  const fetchData = useCallback(async () => {
    if (!company || !recibo) return;
    const { db } = getFirebaseInstances(company);

    setLoading(true);
    try {
      const [detallesSnap, retencionesSnap, mediosSnap, empresaSnap, proveedorSnap, retGananciasSnap] = await Promise.all([
        getDocs(query(collection(db, "DetallePago"), where("reciboId", "==", recibo.id))),
        getDocs(query(collection(db, "RetencionPago"), where("pagoId", "==", recibo.id))),
        getDocs(collection(db, "mediosFinancieros")),
        getDoc(doc(db, "configuracion", "datosEmpresa")),
        getDoc(doc(db, "proveedores", recibo.proveedorId)),
        getDocs(collection(db, "retencionesGanancias")),
      ]);
      
      const mediosMap = new Map(mediosSnap.docs.map(doc => [doc.id, doc.data().nombre]));

      setDetalles(detallesSnap.docs.map(doc => {
          const data = doc.data();
          return {
              id: doc.id,
              medioFinancieroId: data.medioFinancieroId,
              medioFinancieroNombre: mediosMap.get(data.medioFinancieroId) || 'Desconocido',
              importe: Math.abs(data.importe),
              chequeNumero: data.chequeNumero || data.numeroCheque,
              banco: data.banco,
          }
      }));
      
      const allRetencionesConfig = new Map();
      retGananciasSnap.forEach(doc => allRetencionesConfig.set(doc.id, doc.data()));
      const retencionesGeneralesSnap = await getDocs(collection(db, "retenciones"));
      retencionesGeneralesSnap.forEach(doc => allRetencionesConfig.set(doc.id, doc.data()));

      const retencionesList = retencionesSnap.docs.map(retDoc => {
          const retencion = retDoc.data();
          const config = allRetencionesConfig.get(retencion.retencionId);
          return {
              id: retDoc.id, // Use the document ID from RetencionPago as the key
              retencionId: retencion.retencionId,
              retencionNombre: config?.descripcion || config?.nombre || 'Retención Desconocida',
              importe: retencion.importe,
          };
      });
      setRetenciones(retencionesList);

      if(empresaSnap.exists()) {
        setDatosEmpresa(empresaSnap.data() as DatosEmpresa);
      }

      if(proveedorSnap.exists()){
        setProveedor({id: proveedorSnap.id, ...proveedorSnap.data()} as Proveedor);
      }

      setRetencionesGananciasData(retGananciasSnap.docs.map(d => d.data() as RetencionGanancias));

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
  
  const retencionIIBB = useMemo(() => retenciones.find(r => r.retencionNombre.toLowerCase().includes('iibb')), [retenciones]);
  const retencionGanancias = useMemo(() => retenciones.find(r => r.retencionNombre.toLowerCase().includes('ganancias')), [retenciones]);

  const handleGeneratePDF = () => {
    if (!recibo || !datosEmpresa) return;

    const doc = new jsPDF();
    const fechaEmision = format(recibo.fecha.toDate(), 'dd/MM/yyyy');
    const numeroRecibo = String(recibo.numero).padStart(8, '0');

    // Header
    doc.setFontSize(16);
    doc.text(`Recibo de Pago`, 105, 20, { align: 'center' });
    doc.setFontSize(10);
    doc.text(`Fecha: ${fechaEmision}`, 190, 20, { align: 'right' });
    doc.text(`Comprobante Nro: ${numeroRecibo}`, 190, 25, { align: 'right' });
    doc.setLineWidth(0.5);
    doc.line(14, 30, 196, 30);

    // Agente de Pago (Datos Empresa)
    doc.setFontSize(12);
    doc.text("Datos del Emisor", 14, 40);
    doc.setFontSize(10);
    doc.text(`Razón Social: ${datosEmpresa.nombre || ''}`, 14, 48);
    doc.text(`CUIT: ${datosEmpresa.cuit || ''}`, 14, 53);
    doc.text(`Domicilio: ${datosEmpresa.domicilio || ''} - ${datosEmpresa.localidad || ''}`, 14, 58);

    // Sujeto Pagado (Proveedor)
    doc.setFontSize(12);
    doc.text("Datos del Proveedor", 105, 40);
    doc.setFontSize(10);
    doc.text(`Razón Social: ${recibo.proveedorNombre || ''}`, 105, 48);
    
    doc.line(14, 65, 196, 65);

    // Body
    doc.setFontSize(12);
    doc.text("Detalle del Pago", 14, 75);
    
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
        foot: [['TOTAL PAGADO', recibo.total.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })]],
        footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' }
    });

    doc.save(`recibo-pago-${numeroRecibo}.pdf`);
  };

  const handlePrintIIBB = () => {
    if (!recibo || !proveedor || !datosEmpresa || !retencionIIBB) return;
    
    const docPdf = new jsPDF();
    docPdf.setFontSize(16);
    docPdf.text("Certificado de Retención", 105, 20, { align: 'center' });
    docPdf.setFontSize(10);
    docPdf.text(`Fecha: ${format(recibo.fecha.toDate(), 'dd/MM/yyyy')}`, 190, 20, { align: 'right' });
    docPdf.text(`Comprobante Nro: ${String(recibo.numero).padStart(8, '0')}`, 190, 25, { align: 'right' });
    docPdf.setFontSize(12);
    docPdf.text("Agente de Retención", 14, 40);
    docPdf.setFontSize(10);
    docPdf.text(`Razón Social: ${datosEmpresa.nombre || ''}`, 14, 48);
    docPdf.text(`CUIT: ${datosEmpresa.cuit || ''}`, 14, 53);
    docPdf.text(`Domicilio: ${datosEmpresa.domicilio || ''} - ${datosEmpresa.localidad || ''}`, 14, 58);
    docPdf.setFontSize(12);
    docPdf.text("Sujeto Retenido", 105, 40);
    docPdf.setFontSize(10);
    docPdf.text(`Razón Social: ${proveedor.nombre}`, 105, 48);
    docPdf.text(`CUIT: ${proveedor.cuit}`, 105, 53);
    docPdf.text(`Domicilio: ${proveedor.domicilio} - ${proveedor.localidad}, ${proveedor.provincia}`, 105, 58);
    docPdf.setLineWidth(0.5);
    docPdf.line(14, 65, 196, 65);
    docPdf.setFontSize(10);
    docPdf.text(`En nuestro carácter de Agentes de Retención de Ingresos Brutos, dejamos constancia que hemos retenido la suma de ${retencionIIBB.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}.`, 14, 75, { maxWidth: 182 });
    docPdf.setFontSize(12);
    docPdf.text(`TOTAL RETENIDO: ${retencionIIBB.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}`, 196, 100, { align: 'right' });
    docPdf.save(`retencion-iibb-${proveedor.cuit}-${recibo.numero}.pdf`);
  };

  const handlePrintGanancias = () => {
    if (!recibo || !proveedor || !datosEmpresa || !retencionGanancias) return;

    const docPdf = new jsPDF();
    docPdf.setFontSize(16);
    docPdf.text("Certificado de Retención - Ganancias", 105, 20, { align: 'center' });
    docPdf.setFontSize(10);
    docPdf.text(`Fecha: ${format(recibo.fecha.toDate(), 'dd/MM/yyyy')}`, 190, 20, { align: 'right' });
    docPdf.text(`Comprobante Nro: ${String(recibo.numero).padStart(8, '0')}`, 190, 25, { align: 'right' });
    docPdf.setLineWidth(0.5);
    docPdf.line(14, 30, 196, 30);
    
    (docPdf as any).autoTable({
        body: [
            ["Agente de Retención", `${datosEmpresa.nombre} - CUIT: ${datosEmpresa.cuit}`],
            ["Sujeto Retenido", `${proveedor.nombre} - CUIT: ${proveedor.cuit}`],
            ["Concepto", "Retención Impuesto a las Ganancias"],
            ["Importe Retenido", retencionGanancias.importe.toLocaleString('es-AR', {style: 'currency', currency: 'ARS'})],
        ],
        startY: 35,
    });

    docPdf.save(`retencion-ganancias-${proveedor.cuit}-${recibo.numero}.pdf`);
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Consulta de Recibo de Pago N° {String(recibo?.numero).padStart(8, '0')}</DialogTitle>
           <DialogDescription>
             Emitido a {recibo?.proveedorNombre} el {recibo?.fecha ? format(recibo.fecha.toDate(), 'dd/MM/yyyy') : ''}
          </DialogDescription>
        </DialogHeader>
        {loading ? <Loader /> : (
            <div className="space-y-4">
                <div>
                    <h3 className="font-semibold mb-2">Instrumentos de Pago</h3>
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
                        <h3 className="font-semibold mb-2">Retenciones Aplicadas</h3>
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
          {retencionIIBB && (
            <Button variant="secondary" onClick={handlePrintIIBB} disabled={loading}>
                <FileText className="mr-2 h-4 w-4"/>Imprimir Ret. IIBB
            </Button>
          )}
          {retencionGanancias && (
            <Button variant="secondary" onClick={handlePrintGanancias} disabled={loading}>
                <FileText className="mr-2 h-4 w-4"/>Imprimir Ret. Ganancias
            </Button>
          )}
          <Button onClick={() => onOpenChange(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
