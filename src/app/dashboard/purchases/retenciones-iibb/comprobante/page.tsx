
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp, getDoc, doc } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Combobox } from "@/components/ui/combobox";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { FileText, ServerCrash } from "lucide-react";
import jsPDF from "jspdf";
import "jspdf-autotable";

import type { Proveedor } from "@/components/proveedor-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";


type ReciboPago = {
    id: string;
    numero: number;
    fecha: Timestamp;
    proveedorId: string;
    total: number;
};

type RetencionPago = {
    pagoId: string;
    importe: number;
    retencionId: string;
};

type DatosEmpresa = {
    nombre?: string;
    cuit?: string;
    domicilio?: string;
    localidad?: string;
    provincia?: string;
};

export default function ComprobanteRetencionPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [loading, setLoading] = useState(true);
    const [proveedores, setProveedores] = useState<Proveedor[]>([]);
    const [selectedProveedor, setSelectedProveedor] = useState<Proveedor | null>(null);
    const [recibos, setRecibos] = useState<ReciboPago[]>([]);
    const [datosEmpresa, setDatosEmpresa] = useState<DatosEmpresa | null>(null);
    const [loadingRecibos, setLoadingRecibos] = useState(false);

    const fetchData = useCallback(async () => {
        if (!company) return;
        setLoading(true);
        const { db } = getFirebaseInstances(company);
        try {
            // First, find all payment IDs that have an IIBB retention
            const retencionesQuery = query(collection(db, "RetencionPago"), where("retencionId", "==", "iibb"));
            const retencionesSnap = await getDocs(retencionesQuery);
            const pagoIdsConRetencion = [...new Set(retencionesSnap.docs.map(d => (d.data() as RetencionPago).pagoId))];
            
            if (pagoIdsConRetencion.length === 0) {
                setProveedores([]);
                setLoading(false);
                return;
            }
            
            // Now, find the receipts corresponding to those payments
            const recibosConRetencionDocs = await fetchDocsInBatches(pagoIdsConRetencion, "ReciboPago", doc.id, db);
            const proveedorIdsConRetencion = [...new Set(recibosConRetencionDocs.map(d => (d.data() as ReciboPago).proveedorId))];

            if (proveedorIdsConRetencion.length === 0) {
                 setProveedores([]);
                 setLoading(false);
                 return;
            }
            
            // Fetch the provider details for those with retentions
            const [proveedoresConRetencionDocs, empresaSnap] = await Promise.all([
                 fetchDocsInBatches(proveedorIdsConRetencion, "proveedores", doc.id, db),
                 getDoc(doc(db, "configuracion", "datosEmpresa"))
            ]);
            
            const proveedoresList = proveedoresConRetencionDocs.map(d => ({ id: d.id, ...d.data() } as Proveedor)).sort((a,b) => a.nombre.localeCompare(b.nombre));

            setProveedores(proveedoresList);

            if (empresaSnap.exists()) {
                setDatosEmpresa(empresaSnap.data() as DatosEmpresa);
            }
        } catch (error) {
            console.error("Error fetching data:", error);
            toast({ title: "Error", description: "No se pudieron cargar los datos iniciales.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [company, toast]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleProveedorSelect = useCallback(async (proveedorId: string) => {
        if (!company || !proveedorId) {
            setRecibos([]);
            setSelectedProveedor(null);
            return;
        }
        const prov = proveedores.find(p => p.id === proveedorId);
        setSelectedProveedor(prov || null);
        setLoadingRecibos(true);
        try {
            const { db } = getFirebaseInstances(company);
            const q = query(collection(db, "ReciboPago"), where("proveedorId", "==", proveedorId));
            const snap = await getDocs(q);
            const recibosList = snap.docs.map(d => ({ id: d.id, ...d.data() } as ReciboPago));
            setRecibos(recibosList.sort((a,b) => b.fecha.toMillis() - a.fecha.toMillis()));
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron cargar los recibos del proveedor.", variant: "destructive" });
        } finally {
            setLoadingRecibos(false);
        }
    }, [company, proveedores, toast]);

    const handleGeneratePDF = useCallback(async (recibo: ReciboPago) => {
        if (!company || !selectedProveedor || !datosEmpresa) return;
        
        try {
            const { db } = getFirebaseInstances(company);
            const qRetencion = query(collection(db, "RetencionPago"), where("pagoId", "==", recibo.id), where("retencionId", "==", "iibb"));
            const retencionSnap = await getDocs(qRetencion);

            if (retencionSnap.empty) {
                toast({ title: "Sin Retención", description: "Este recibo no tiene una retención de IIBB registrada.", variant: "default" });
                return;
            }
            const retencion = retencionSnap.docs[0].data() as RetencionPago;
            
            // Generate PDF logic here
            const doc = new jsPDF();
            doc.setFontSize(16);
            doc.text("Certificado de Retención", 105, 20, { align: 'center' });
            doc.setFontSize(10);
            doc.text(`Fecha: ${format(recibo.fecha.toDate(), 'dd/MM/yyyy')}`, 190, 20, { align: 'right' });
            doc.text(`Comprobante Nro: ${String(recibo.numero).padStart(8, '0')}`, 190, 25, { align: 'right' });
            doc.setFontSize(12);
            doc.text("Agente de Retención", 14, 40);
            doc.setFontSize(10);
            doc.text(`Razón Social: ${datosEmpresa.nombre}`, 14, 48);
            doc.text(`CUIT: ${datosEmpresa.cuit}`, 14, 53);
            doc.text(`Domicilio: ${datosEmpresa.domicilio} - ${datosEmpresa.localidad}, ${datosEmpresa.provincia}`, 14, 58);
            doc.setFontSize(12);
            doc.text("Sujeto Retenido", 105, 40);
            doc.setFontSize(10);
            doc.text(`Razón Social: ${selectedProveedor.nombre}`, 105, 48);
            doc.text(`CUIT: ${selectedProveedor.cuit}`, 105, 53);
            doc.text(`Domicilio: ${selectedProveedor.domicilio} - ${selectedProveedor.localidad}, ${selectedProveedor.provincia}`, 105, 58);
            doc.setLineWidth(0.5);
            doc.line(14, 65, 196, 65);
            doc.setFontSize(10);
            doc.text(`En nuestro carácter de Agentes de Retención de Ingresos Brutos de la Provincia de Buenos Aires, dejamos constancia que hemos retenido la suma de ${retencion.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}.`, 14, 75, { maxWidth: 182 });
            doc.setFontSize(12);
            doc.text(`TOTAL RETENIDO: ${retencion.importe.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}`, 196, 100, { align: 'right' });
            doc.save(`retencion-iibb-${selectedProveedor.cuit}-${recibo.numero}.pdf`);

        } catch (error) {
            toast({ title: "Error", description: "No se pudo generar el PDF.", variant: "destructive" });
        }

    }, [company, selectedProveedor, datosEmpresa, toast]);


    return(
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Comprobantes de Retención IIBB</h1>
            <Card>
                <CardHeader><CardTitle>Seleccionar Proveedor</CardTitle></CardHeader>
                <CardContent>
                    <Combobox
                        options={proveedores.map(p => ({ value: p.id!, label: `${p.cuit} - ${p.nombre}` }))}
                        value={selectedProveedor?.id || ""}
                        onChange={(id) => handleProveedorSelect(id)}
                        placeholder="Buscar proveedor..."
                        notfoundtext="No se encontraron proveedores con retenciones de IIBB."
                        disabled={loading}
                    />
                </CardContent>
            </Card>

            {selectedProveedor && (
                <Card>
                    <CardHeader><CardTitle>Recibos de Pago de {selectedProveedor.nombre}</CardTitle></CardHeader>
                    <CardContent>
                        <div className="rounded-lg border shadow-sm">
                            <Table>
                                <TableHeader><TableRow>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Número</TableHead>
                                    <TableHead className="text-right">Total Recibo</TableHead>
                                    <TableHead className="text-center">Acción</TableHead>
                                </TableRow></TableHeader>
                                <TableBody>
                                    {loadingRecibos ? (
                                        <TableRow><TableCell colSpan={4}><Loader/></TableCell></TableRow>
                                    ) : recibos.length > 0 ? (
                                        recibos.map(recibo => (
                                            <TableRow key={recibo.id}>
                                                <TableCell>{format(recibo.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                                <TableCell className="font-mono">{String(recibo.numero).padStart(8, '0')}</TableCell>
                                                <TableCell className="text-right font-mono">{recibo.total.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>
                                                <TableCell className="text-center">
                                                    <Button variant="outline" size="sm" onClick={() => handleGeneratePDF(recibo)}>
                                                        <FileText className="mr-2 h-4 w-4"/>
                                                        Generar PDF
                                                    </Button>
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                         <TableRow>
                                            <TableCell colSpan={4} className="text-center h-48">
                                                 <div className="flex flex-col items-center gap-4">
                                                    <ServerCrash className="w-16 h-16 text-muted-foreground" />
                                                    <h3 className="text-lg font-semibold">No se encontraron recibos</h3>
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            )}
        </div>
    );
}

