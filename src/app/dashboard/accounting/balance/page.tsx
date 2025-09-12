
"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, orderBy, Timestamp } from "firebase/firestore";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileDown, FileText, CalendarIcon } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import type { Account } from "@/components/account-form-dialog";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";

type BalanceData = {
    cuentaCodigo: string;
    cuentaNombre: string;
    saldoInicial: number;
    debe: number;
    haber: number;
    saldoFinal: number;
};

const formSchema = z.object({
  fechaDesde: z.date({ required_error: "La fecha 'desde' es requerida." }),
  fechaHasta: z.date({ required_error: "La fecha 'hasta' es requerida." }),
}).refine(data => data.fechaHasta >= data.fechaDesde, {
    message: "La fecha 'hasta' debe ser posterior o igual a la fecha 'desde'.",
    path: ["fechaHasta"],
});

type FormData = z.infer<typeof formSchema>;

export default function BalancePage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [reportData, setReportData] = useState<BalanceData[]>([]);
    const [loading, setLoading] = useState(false);
    const [showReport, setShowReport] = useState(false);
    
    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            fechaDesde: new Date(),
            fechaHasta: new Date(),
        },
    });

    const onSubmit = async (data: FormData) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);

        setLoading(true);
        setShowReport(true);
        setReportData([]);
        
        try {
            const [accountsSnap, detallesSnap, comprobantesSnap] = await Promise.all([
                getDocs(query(collection(db, "accounts"), orderBy("codigo"))),
                getDocs(collection(db, "DetalleAsiento")),
                getDocs(collection(db, "ComprobanteContable")),
            ]);
            
            const accounts = accountsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Account));
            const comprobantesMap = new Map(comprobantesSnap.docs.map(doc => [doc.id, (doc.data().fecha as Timestamp).toDate()]));

            const saldos: Record<string, Omit<BalanceData, 'cuentaCodigo' | 'cuentaNombre'>> = {};

            detallesSnap.forEach(doc => {
                const detalle = doc.data();
                const fecha = comprobantesMap.get(detalle.comprobanteContableId);

                if (!saldos[detalle.cuentaCodigo]) {
                    saldos[detalle.cuentaCodigo] = { saldoInicial: 0, debe: 0, haber: 0, saldoFinal: 0 };
                }

                if (fecha) {
                    if (fecha < data.fechaDesde) {
                        saldos[detalle.cuentaCodigo].saldoInicial += detalle.debe - detalle.haber;
                    } else if (fecha >= data.fechaDesde && fecha <= data.fechaHasta) {
                        saldos[detalle.cuentaCodigo].debe += detalle.debe;
                        saldos[detalle.cuentaCodigo].haber += detalle.haber;
                    }
                }
            });

            const dataList = accounts
                .map(acc => {
                    const s = saldos[acc.codigo] || { saldoInicial: 0, debe: 0, haber: 0, saldoFinal: 0 };
                    return {
                        cuentaCodigo: acc.codigo,
                        cuentaNombre: acc.nombre,
                        saldoInicial: s.saldoInicial,
                        debe: s.debe,
                        haber: s.haber,
                        saldoFinal: s.saldoInicial + s.debe - s.haber,
                    }
                })
                .filter(item => item.saldoInicial !== 0 || item.debe !== 0 || item.haber !== 0);

            setReportData(dataList);
            if (dataList.length === 0) {
                 toast({ title: "Sin resultados", description: "No se encontraron movimientos para el período seleccionado." });
            }
            
        } catch (error) {
            console.error("Error fetching report data: ", error);
            toast({ title: "Error", description: "No se pudo generar el balance.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };
    
    const totals = useMemo(() => {
        return reportData.reduce((acc, item) => ({
            saldoInicialDeudor: acc.saldoInicialDeudor + (item.saldoInicial > 0 ? item.saldoInicial : 0),
            saldoInicialAcreedor: acc.saldoInicialAcreedor + (item.saldoInicial < 0 ? Math.abs(item.saldoInicial) : 0),
            debe: acc.debe + item.debe,
            haber: acc.haber + item.haber,
            saldoFinalDeudor: acc.saldoFinalDeudor + (item.saldoFinal > 0 ? item.saldoFinal : 0),
            saldoFinalAcreedor: acc.saldoFinalAcreedor + (item.saldoFinal < 0 ? Math.abs(item.saldoFinal) : 0),
        }), { saldoInicialDeudor: 0, saldoInicialAcreedor: 0, debe: 0, haber: 0, saldoFinalDeudor: 0, saldoFinalAcreedor: 0 });
    }, [reportData]);
    
    const formatCurrency = (value: number) => value === 0 ? '' : value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

    const handleExportPDF = () => {
        const doc = new jsPDF({ orientation: 'landscape' });
        const { fechaDesde, fechaHasta } = form.getValues();
        doc.text(`Balance de Sumas y Saldos desde ${format(fechaDesde, 'dd/MM/yyyy')} hasta ${format(fechaHasta, 'dd/MM/yyyy')}`, 14, 16);
        
        (doc as any).autoTable({
            head: [['Cuenta', 'Nombre', 'S.I. Deudor', 'S.I. Acreedor', 'Debe', 'Haber', 'S.F. Deudor', 'S.F. Acreedor']],
            body: reportData.map(item => [
                item.cuentaCodigo,
                item.cuentaNombre,
                formatCurrency(item.saldoInicial > 0 ? item.saldoInicial : 0),
                formatCurrency(item.saldoInicial < 0 ? Math.abs(item.saldoInicial) : 0),
                formatCurrency(item.debe),
                formatCurrency(item.haber),
                formatCurrency(item.saldoFinal > 0 ? item.saldoFinal : 0),
                formatCurrency(item.saldoFinal < 0 ? Math.abs(item.saldoFinal) : 0),
            ]),
            foot: [['', 'TOTALES', formatCurrency(totals.saldoInicialDeudor), formatCurrency(totals.saldoInicialAcreedor), formatCurrency(totals.debe), formatCurrency(totals.haber), formatCurrency(totals.saldoFinalDeudor), formatCurrency(totals.saldoFinalAcreedor)]],
            startY: 25,
            styles: { fontSize: 8 },
            footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' },
        });
        doc.save(`balance-${format(fechaDesde, 'yyyyMMdd')}-${format(fechaHasta, 'yyyyMMdd')}.pdf`);
    };
    
    const handleExportExcel = () => {
        const { fechaDesde, fechaHasta } = form.getValues();
        const dataToExport = reportData.map(item => ({
            'Cuenta': item.cuentaCodigo,
            'Nombre': item.cuentaNombre,
            'S.I. Deudor': item.saldoInicial > 0 ? item.saldoInicial : 0,
            'S.I. Acreedor': item.saldoInicial < 0 ? Math.abs(item.saldoInicial) : 0,
            'Debe': item.debe,
            'Haber': item.haber,
            'S.F. Deudor': item.saldoFinal > 0 ? item.saldoFinal : 0,
            'S.F. Acreedor': item.saldoFinal < 0 ? Math.abs(item.saldoFinal) : 0,
        }));
        
        dataToExport.push({
            'Cuenta': '', 'Nombre': 'TOTALES',
            'S.I. Deudor': totals.saldoInicialDeudor, 'S.I. Acreedor': totals.saldoInicialAcreedor,
            'Debe': totals.debe, 'Haber': totals.haber,
            'S.F. Deudor': totals.saldoFinalDeudor, 'S.F. Acreedor': totals.saldoFinalAcreedor,
        });
        
        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Balance');
        XLSX.writeFile(workbook, `balance-${format(fechaDesde, 'yyyyMMdd')}-${format(fechaHasta, 'yyyyMMdd')}.xlsx`);
    };

    return (
        <div className="flex flex-1 flex-col gap-4">
            <h1 className="text-3xl font-bold tracking-tight">Balance de Sumas y Saldos</h1>
            
            <Card>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)}>
                        <CardHeader><CardTitle>Generar Balance</CardTitle></CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
                             <FormField control={form.control} name="fechaDesde" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha Desde</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                             <FormField control={form.control} name="fechaHasta" render={({ field }) => (<FormItem className="flex flex-col"><FormLabel>Fecha Hasta</FormLabel><Popover><PopoverTrigger asChild><Button variant={"outline"} className={cn("justify-start text-left font-normal", !field.value && "text-muted-foreground")}><CalendarIcon className="mr-2 h-4 w-4" />{field.value ? format(field.value, "dd/MM/yyyy") : <span>Seleccione</span>}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus /></PopoverContent></Popover><FormMessage /></FormItem>)} />
                        </CardContent>
                        <CardFooter>
                            <Button type="submit" loading={loading}>Generar Balance</Button>
                        </CardFooter>
                    </form>
                </Form>
            </Card>

            {showReport && (
                 <Card>
                    <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Balance del {format(form.getValues('fechaDesde'), 'dd/MM/yyyy')} al {format(form.getValues('fechaHasta'), 'dd/MM/yyyy')}</CardTitle>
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
                                        <TableHead>Cuenta</TableHead>
                                        <TableHead>Nombre</TableHead>
                                        <TableHead className="text-right">S.I. Deudor</TableHead>
                                        <TableHead className="text-right">S.I. Acreedor</TableHead>
                                        <TableHead className="text-right">Debe</TableHead>
                                        <TableHead className="text-right">Haber</TableHead>
                                        <TableHead className="text-right">S.F. Deudor</TableHead>
                                        <TableHead className="text-right">S.F. Acreedor</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {reportData.map((item) => (
                                        <TableRow key={item.cuentaCodigo}>
                                            <TableCell className="font-mono">{item.cuentaCodigo}</TableCell>
                                            <TableCell>{item.cuentaNombre}</TableCell>
                                            <TableCell className="text-right font-mono">{formatCurrency(item.saldoInicial > 0 ? item.saldoInicial : 0)}</TableCell>
                                            <TableCell className="text-right font-mono text-destructive">{formatCurrency(item.saldoInicial < 0 ? Math.abs(item.saldoInicial) : 0)}</TableCell>
                                            <TableCell className="text-right font-mono">{formatCurrency(item.debe)}</TableCell>
                                            <TableCell className="text-right font-mono text-destructive">{formatCurrency(item.haber)}</TableCell>
                                            <TableCell className="text-right font-mono font-bold">{formatCurrency(item.saldoFinal > 0 ? item.saldoFinal : 0)}</TableCell>
                                            <TableCell className="text-right font-mono font-bold text-destructive">{formatCurrency(item.saldoFinal < 0 ? Math.abs(item.saldoFinal) : 0)}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                                 <TableFooter>
                                    <TableRow className="bg-muted/50 font-bold">
                                        <TableCell colSpan={2} className="text-right text-lg">TOTALES</TableCell>
                                        <TableCell className="text-right text-lg font-mono">{formatCurrency(totals.saldoInicialDeudor)}</TableCell>
                                        <TableCell className="text-right text-lg font-mono">{formatCurrency(totals.saldoInicialAcreedor)}</TableCell>
                                        <TableCell className="text-right text-lg font-mono">{formatCurrency(totals.debe)}</TableCell>
                                        <TableCell className="text-right text-lg font-mono">{formatCurrency(totals.haber)}</TableCell>
                                        <TableCell className="text-right text-lg font-mono">{formatCurrency(totals.saldoFinalDeudor)}</TableCell>
                                        <TableCell className="text-right text-lg font-mono">{formatCurrency(totals.saldoFinalAcreedor)}</TableCell>
                                    </TableRow>
                                </TableFooter>
                            </Table>
                        </ScrollArea>
                        )}
                    </CardContent>
                </Card>
            )}
        </div>
    );
}

    