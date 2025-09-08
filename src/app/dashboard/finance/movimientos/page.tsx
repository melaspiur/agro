
"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { collection, getDocs, query, where, documentId, Timestamp } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { useCompany } from "@/context/company-context";
import { format } from "date-fns";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { FileDown, FileText } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { MedioFinanciero } from "@/components/medio-financiero-form-dialog";

type Movimiento = {
    id: string;
    fecha: Date;
    medioFinancieroId: string;
    medioFinancieroNombre: string;
    referencia: string; // Recibo N°, Cheque N°, etc.
    debito: number;
    credito: number;
    saldo: number;
};

export default function MovimientosPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
    const [medios, setMedios] = useState<MedioFinanciero[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedMedios, setSelectedMedios] = useState<Record<string, boolean>>({});

    const fetchData = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoading(true);
        try {
            const [mediosSnap, fondosSnap, recibosPagoSnap, recibosCobranzaSnap] = await Promise.all([
                getDocs(collection(db, "mediosFinancieros")),
                getDocs(collection(db, "DetalleFondo")),
                getDocs(collection(db, "ReciboPago")),
                getDocs(collection(db, "ReciboCobranza")),
            ]);

            const mediosList = mediosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as MedioFinanciero)).sort((a,b) => a.codigo - b.codigo);
            setMedios(mediosList);
            
            const mediosMap = new Map(mediosList.map(m => [m.id, m.nombre]));
            const medioChequeTercero = mediosList.find(m => m.tipo === 'Cheque Terc.');

            const recibosMap = new Map([
                ...recibosPagoSnap.docs.map(doc => [doc.id, { fecha: (doc.data().fecha as Timestamp).toDate(), numero: `P-${String(doc.data().numero).padStart(8, '0')}` }]),
                ...recibosCobranzaSnap.docs.map(doc => [doc.id, { fecha: (doc.data().fecha as Timestamp).toDate(), numero: `C-${String(doc.data().numero).padStart(8, '0')}` }])
            ]);

            const allMovimientos = fondosSnap.docs.flatMap(doc => {
                const data = doc.data();
                const recibo = recibosMap.get(data.comprobanteFondoId);
                const esChequeTercero = medioChequeTercero && data.medioFinancieroId === medioChequeTercero.id;
                
                let referencia = recibo?.numero || "N/A";
                if (data.numeroCheque) {
                    referencia = `${referencia} / Ch: ${data.numeroCheque}`;
                }

                const movimientosGenerados = [];

                // Movimiento original (cobranza o pago)
                movimientosGenerados.push({
                    id: doc.id,
                    fecha: recibo?.fecha || new Date(),
                    medioFinancieroId: data.medioFinancieroId,
                    medioFinancieroNombre: mediosMap.get(data.medioFinancieroId) || "Desconocido",
                    referencia: referencia,
                    importe: data.importe || 0,
                });
                
                // Si un cheque de tercero fue usado (aplicado), generar un segundo movimiento de crédito
                if (esChequeTercero && data.aplicado === true && data.fechaAplicado) {
                    movimientosGenerados.push({
                        id: `${doc.id}-aplicado`,
                        fecha: (data.fechaAplicado as Timestamp).toDate(),
                        medioFinancieroId: data.medioFinancieroId,
                        medioFinancieroNombre: mediosMap.get(data.medioFinancieroId) || "Desconocido",
                        referencia: `Aplicación Ch: ${data.numeroCheque}`,
                        importe: (data.importe || 0) * -1, // El crédito es un importe negativo
                    });
                }
                
                return movimientosGenerados;
            }).sort((a, b) => a.fecha.getTime() - b.fecha.getTime());
            
            let saldosPorMedio: Record<string, number> = {};
            
            const movimientosConSaldo = allMovimientos.map(mov => {
                if (saldosPorMedio[mov.medioFinancieroId] === undefined) {
                    saldosPorMedio[mov.medioFinancieroId] = 0;
                }
                saldosPorMedio[mov.medioFinancieroId] += mov.importe;

                return {
                    ...mov,
                    debito: mov.importe > 0 ? mov.importe : 0,
                    credito: mov.importe < 0 ? Math.abs(mov.importe) : 0,
                    saldo: saldosPorMedio[mov.medioFinancieroId]
                }
            });
            
            setMovimientos(movimientosConSaldo);

        } catch (error) {
            console.error(error);
            toast({ title: "Error", description: "No se pudieron cargar los movimientos.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    }, [company, toast]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const handleMedioSelect = (medioId: string, checked: boolean) => {
        setSelectedMedios(prev => {
            const newSelected = { ...prev };
            if (checked) {
                newSelected[medioId] = true;
            } else {
                delete newSelected[medioId];
            }
            return newSelected;
        });
    };
    
    const handleSelectAll = (checked: boolean) => {
        if(checked) {
            const allSelected = medios.reduce((acc, medio) => {
                acc[medio.id!] = true;
                return acc;
            }, {} as Record<string, boolean>);
            setSelectedMedios(allSelected);
        } else {
            setSelectedMedios({});
        }
    }

    const filteredMovimientos = useMemo(() => {
        if (Object.keys(selectedMedios).length === 0) {
            return movimientos;
        }
        return movimientos.filter(mov => selectedMedios[mov.medioFinancieroId]);
    }, [movimientos, selectedMedios]);
    
    const formatCurrency = (value: number) => value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

    const handleExportPDF = () => {
        const doc = new jsPDF();
        doc.text("Movimientos Financieros", 14, 16);
        
        (doc as any).autoTable({
            head: [['Fecha', 'Medio Financiero', 'Referencia', 'Débito', 'Crédito', 'Saldo']],
            body: filteredMovimientos.map(mov => [
                format(mov.fecha, 'dd/MM/yyyy'),
                mov.medioFinancieroNombre,
                mov.referencia,
                mov.debito > 0 ? formatCurrency(mov.debito) : '',
                mov.credito > 0 ? formatCurrency(mov.credito) : '',
                formatCurrency(mov.saldo)
            ]),
            startY: 20,
            styles: { fontSize: 8 },
        });

        doc.save('movimientos-financieros.pdf');
    };

    const handleExportExcel = () => {
        const dataToExport = filteredMovimientos.map(mov => ({
            'Fecha': format(mov.fecha, 'dd/MM/yyyy'),
            'Medio Financiero': mov.medioFinancieroNombre,
            'Referencia': mov.referencia,
            'Débito': mov.debito,
            'Crédito': mov.credito,
            'Saldo': mov.saldo,
        }));
        
        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Movimientos');
        XLSX.writeFile(workbook, 'movimientos-financieros.xlsx');
    };

    if(loading) return <Loader/>

    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Movimientos Financieros</h1>
             <Card>
                <CardHeader>
                    <CardTitle>Filtros</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-4 items-center">
                    <div className="flex items-center space-x-2">
                        <Checkbox id="select-all" onCheckedChange={(checked) => handleSelectAll(!!checked)} checked={Object.keys(selectedMedios).length === medios.length} />
                        <label htmlFor="select-all" className="text-sm font-medium leading-none">
                            Todos
                        </label>
                    </div>
                   {medios.map(medio => (
                       <div key={medio.id} className="flex items-center space-x-2">
                            <Checkbox id={medio.id} checked={!!selectedMedios[medio.id!]} onCheckedChange={(checked) => handleMedioSelect(medio.id!, !!checked)} />
                            <label htmlFor={medio.id} className="text-sm font-medium leading-none">
                                {medio.nombre}
                            </label>
                       </div>
                   ))}
                </CardContent>
            </Card>

            <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                    <CardTitle>Detalle de Movimientos</CardTitle>
                    <div className="flex gap-2">
                        <Button onClick={handleExportPDF} variant="outline" size="sm" disabled={filteredMovimientos.length === 0}><FileText className="mr-2 h-4 w-4" />PDF</Button>
                        <Button onClick={handleExportExcel} variant="outline" size="sm" disabled={filteredMovimientos.length === 0}><FileDown className="mr-2 h-4 w-4" />Excel</Button>
                    </div>
                </CardHeader>
                 <CardContent>
                    <ScrollArea className="h-[600px] w-full">
                        <Table>
                            <TableHeader className="sticky top-0 bg-background">
                                <TableRow>
                                    <TableHead>Fecha</TableHead>
                                    <TableHead>Medio Financiero</TableHead>
                                    <TableHead>Referencia</TableHead>
                                    <TableHead className="text-right">Débito</TableHead>
                                    <TableHead className="text-right">Crédito</TableHead>
                                    <TableHead className="text-right">Saldo</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredMovimientos.length > 0 ? filteredMovimientos.map(mov => (
                                    <TableRow key={mov.id}>
                                        <TableCell>{format(mov.fecha, 'dd/MM/yyyy')}</TableCell>
                                        <TableCell>{mov.medioFinancieroNombre}</TableCell>
                                        <TableCell>{mov.referencia}</TableCell>
                                        <TableCell className="text-right font-mono">{mov.debito > 0 ? formatCurrency(mov.debito) : ''}</TableCell>
                                        <TableCell className="text-right font-mono text-destructive">{mov.credito > 0 ? formatCurrency(mov.credito) : ''}</TableCell>
                                        <TableCell className="text-right font-mono font-bold">{formatCurrency(mov.saldo)}</TableCell>
                                    </TableRow>
                                )) : (
                                     <TableRow><TableCell colSpan={6} className="h-24 text-center">No se encontraron movimientos para los filtros seleccionados.</TableCell></TableRow>
                                )}
                            </TableBody>
                        </Table>
                    </ScrollArea>
                 </CardContent>
            </Card>
        </div>
    );
}
