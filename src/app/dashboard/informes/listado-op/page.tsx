
"use client";

import React, { useState, useEffect, useCallback } from "react";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileDown, FileText } from "lucide-react";
import type { OrdenProduccion } from "@/components/orden-produccion-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";
import { useCompany } from "@/context/company-context";

type ReportData = OrdenProduccion & {
    costoTotal: number;
}

export default function ListadoOpPage() {
    const { toast } = useToast();
    const [reportData, setReportData] = useState<ReportData[]>([]);
    const [loading, setLoading] = useState(true);
    const { company } = useCompany();

    const formatCurrency = (value: number) => {
        return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    }

    const fetchData = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoading(true);
        try {
            const opSnap = await getDocs(collection(db, "ordenesProduccion"));
            const ordenesList = opSnap.docs.map(doc => ({ 
                id: doc.id,
                 ...doc.data(),
                fechaInicio: (doc.data().fechaInicio as Timestamp).toDate(),
                fechaCierre: (doc.data().fechaCierre as Timestamp).toDate(),
            } as OrdenProduccion));

            if (ordenesList.length === 0) {
                setReportData([]);
                setLoading(false);
                return;
            }

            const opIds = ordenesList.map(op => op.id!);
            const movsSnap = await fetchDocsInBatches(opIds, "MovimientoCostoOP", "ordenProduccionId", db);
            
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

            setReportData(finalData);

        } catch (error) {
            console.error("Error fetching report data: ", error);
            toast({
                title: "Error",
                description: "No se pudo generar el informe.",
                variant: "destructive"
            });
        } finally {
            setLoading(false);
        }
    }, [company, toast]);
    
    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleExportPDF = () => {
        const doc = new jsPDF({ orientation: 'landscape' });
        doc.text(`Listado de Órdenes de Producción`, 14, 16);
        
        const head = [['N°', 'Descripción', 'Campaña', 'Superficie', 'F. Inicio', 'F. Cierre', 'Estado', 'Costo Total']];
        const body = reportData.map(item => [
            item.numero,
            item.descripcion,
            item.campana,
            item.superficie.toLocaleString('es-AR'),
            format(item.fechaInicio, 'dd/MM/yyyy'),
            format(item.fechaCierre, 'dd/MM/yyyy'),
            item.estado,
            formatCurrency(item.costoTotal),
        ]);

        (doc as any).autoTable({
            head,
            body,
            startY: 20,
            styles: { fontSize: 8 },
        });

        doc.save(`listado-op.pdf`);
    };

    const handleExportExcel = () => {
        const dataToExport = reportData.map(item => ({
            'Número': item.numero,
            'Descripción': item.descripcion,
            'Campaña': item.campana,
            'Superficie (ha)': item.superficie,
            'Fecha Inicio': format(item.fechaInicio, 'dd/MM/yyyy'),
            'Fecha Cierre': format(item.fechaCierre, 'dd/MM/yyyy'),
            'Estado': item.estado,
            'Costo Total': item.costoTotal,
        }));
        
        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Listado OP');
        XLSX.writeFile(workbook, `listado-op.xlsx`);
    };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Listado de Órdenes de Producción</h1>
      
        <Card>
            <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>
                    Resumen de Costos por Orden de Producción
                </CardTitle>
                <div className="flex gap-2">
                    <Button onClick={handleExportPDF} variant="outline" size="sm" disabled={reportData.length === 0}><FileText className="mr-2 h-4 w-4" />PDF</Button>
                    <Button onClick={handleExportExcel} variant="outline" size="sm" disabled={reportData.length === 0}><FileDown className="mr-2 h-4 w-4" />Excel</Button>
                </div>
            </CardHeader>
            <CardContent>
                {loading ? <Loader /> : (
                <ScrollArea className="h-[600px] w-full">
                    <Table>
                        <TableHeader className="sticky top-0 bg-background">
                            <TableRow>
                                <TableHead>N°</TableHead>
                                <TableHead>Descripción</TableHead>
                                <TableHead>Campaña</TableHead>
                                <TableHead className="text-right">Superficie (ha)</TableHead>
                                <TableHead>Estado</TableHead>
                                <TableHead className="text-right">Costo Total</TableHead>
                                <TableHead className="text-right">Costo por ha</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {reportData.map((item) => (
                                <TableRow key={item.id}>
                                    <TableCell>{item.numero}</TableCell>
                                    <TableCell>{item.descripcion}</TableCell>
                                    <TableCell>{item.campana}</TableCell>
                                    <TableCell className="text-right">{item.superficie.toLocaleString('es-AR')}</TableCell>
                                    <TableCell>{item.estado}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{formatCurrency(item.costoTotal)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.superficie > 0 ? item.costoTotal / item.superficie : 0)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </ScrollArea>
                )}
            </CardContent>
        </Card>
    </div>
  );
}
