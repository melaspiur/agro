
"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, DocumentData, Timestamp, documentId, orderBy } from "firebase/firestore";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format, startOfMonth, endOfMonth } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileDown, FileText } from "lucide-react";
import { Combobox, ComboboxOption } from "@/components/ui/combobox";
import type { Account } from "@/components/account-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { PeriodoInput } from "@/components/periodo-input";
import type { IndiceAjuste } from "@/components/ajuste-inflacion-form-dialog";

type ReportData = {
    fecha: Date;
    comprobanteNumero: string;
    comprobanteTipo: string;
    descripcion: string;
    debe: number;
    haber: number;
    saldo: number;
}

const formSchema = z.object({
  periodo: z.string(),
  todosLosPeriodos: z.boolean().default(false),
  cuentaCodigo: z.string().min(1, "Debes seleccionar una cuenta contable."),
  ajustarPorInflacion: z.boolean().default(false),
  periodoAjuste: z.string().optional(),
}).refine(data => {
    if (!data.todosLosPeriodos) {
        return /^(0[1-9]|1[0-2])\/\d{4}$/.test(data.periodo);
    }
    return true;
}, {
    message: "El formato del período debe ser MM/AAAA",
    path: ["periodo"],
}).refine(data => {
    if (data.ajustarPorInflacion) {
        return data.periodoAjuste && /^(0[1-9]|1[0-2])\/\d{4}$/.test(data.periodoAjuste);
    }
    return true;
}, {
    message: "Debe seleccionar un período de ajuste válido.",
    path: ["periodoAjuste"],
});


type FormData = z.infer<typeof formSchema>;

export default function MayorPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [reportData, setReportData] = useState<ReportData[]>([]);
    const [saldoAnterior, setSaldoAnterior] = useState(0);
    const [loading, setLoading] = useState(false);
    const [showReport, setShowReport] = useState(false);
    const [cuentas, setCuentas] = useState<ComboboxOption[]>([]);
    const [loadingCuentas, setLoadingCuentas] = useState(true);

    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            periodo: format(new Date(), "MM/yyyy"),
            cuentaCodigo: "",
            todosLosPeriodos: false,
            ajustarPorInflacion: false,
            periodoAjuste: format(new Date(), "MM/yyyy"),
        },
    });

    const fetchCuentas = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        try {
            const q = query(collection(db, "accounts"), orderBy("codigo"));
            const querySnapshot = await getDocs(q);
            const cuentasList = querySnapshot.docs
                .map(doc => doc.data() as Account)
                .filter(c => c.movimiento === true)
                .map(c => ({ value: c.codigo, label: `${c.codigo} - ${c.nombre}` }));
            setCuentas(cuentasList);
        } catch (error) {
             toast({ title: "Error", description: "No se pudieron cargar las cuentas contables.", variant: "destructive" });
        } finally {
            setLoadingCuentas(false);
        }
    }, [company, toast]);

    useEffect(() => {
        fetchCuentas();
    }, [fetchCuentas]);

    const onSubmit = async (data: FormData) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);

        setLoading(true);
        setShowReport(true);
        setReportData([]);
        setSaldoAnterior(0);
        
        try {
             // 1. Fetch inflation indices if adjustment is enabled
            let indicesMap = new Map<string, number>();
            if (data.ajustarPorInflacion) {
                const indicesSnap = await getDocs(collection(db, "indicesAjuste"));
                indicesSnap.forEach(doc => {
                    const indiceData = doc.data() as IndiceAjuste;
                    indicesMap.set(indiceData.periodo, indiceData.indice);
                });
            }

            const getCoeficiente = (fechaMovimiento: Date): number => {
                if (!data.ajustarPorInflacion || !data.periodoAjuste) return 1;

                const periodoOrigen = format(fechaMovimiento, 'MM/yyyy');
                const indiceOrigen = indicesMap.get(periodoOrigen);
                const indiceDestino = indicesMap.get(data.periodoAjuste);

                if (!indiceOrigen || !indiceDestino) {
                    // toast({ title: "Advertencia", description: `Falta índice para el período ${periodoOrigen} o ${data.periodoAjuste}. No se ajustará este movimiento.`});
                    return 1;
                }
                return indiceDestino / indiceOrigen;
            };

            // 2. Fetch all details for the account
            const detailQuery = query(collection(db, "DetalleAsiento"), where("cuentaCodigo", "==", data.cuentaCodigo));
            const detailSnapshot = await getDocs(detailQuery);
            
            if (detailSnapshot.empty) {
                toast({ title: "Sin resultados", description: "No se encontraron movimientos para esta cuenta." });
                setLoading(false);
                return;
            }

            // 3. Get comprobante IDs and fetch them
            const comprobanteIds = [...new Set(detailSnapshot.docs.map(doc => doc.data().comprobanteContableId))];
            const comprobantesDocs = await fetchDocsInBatches(comprobanteIds, "ComprobanteContable", documentId(), db);
            const comprobantesMap = new Map(comprobantesDocs.map(doc => [doc.id, doc.data()]));

            // 4. Join details with headers
            const allMovements = detailSnapshot.docs.map(doc => {
                const detalle = doc.data();
                const comprobante = comprobantesMap.get(detalle.comprobanteContableId);
                const fecha = (comprobante?.fecha as Timestamp)?.toDate();
                if (!fecha) return null;

                const coeficiente = getCoeficiente(fecha);

                return {
                    fecha: fecha,
                    comprobanteNumero: comprobante?.numero,
                    comprobanteTipo: comprobante?.tipo,
                    descripcion: comprobante?.descripcion,
                    debe: (detalle.debe || 0) * coeficiente,
                    haber: (detalle.haber || 0) * coeficiente,
                };
            }).filter(Boolean) as Omit<ReportData, 'saldo'>[];

            // 5. Calculate initial balance and filter for the period
            let saldoAcumulado = 0;
            let movementsInPeriod: Omit<ReportData, 'saldo'>[] = [];
            
            const [mes, ano] = data.periodo.split('/');
            const startDate = startOfMonth(new Date(parseInt(ano), parseInt(mes) - 1));

            allMovements.forEach(mov => {
                if (!data.todosLosPeriodos && mov.fecha < startDate) {
                    saldoAcumulado += mov.debe - mov.haber;
                } else if (data.todosLosPeriodos || (mov.fecha >= startDate && mov.fecha <= endOfMonth(startDate))) {
                    movementsInPeriod.push(mov);
                }
            });
            
            setSaldoAnterior(saldoAcumulado);
            
            // 6. Sort and calculate running balance for the final report
            const sortedData = movementsInPeriod.sort((a,b) => a.fecha.getTime() - b.fecha.getTime());
            
            const finalList = sortedData.map(item => {
                saldoAcumulado += item.debe - item.haber;
                return { ...item, saldo: saldoAcumulado };
            });
            
            setReportData(finalList);

        } catch (error) {
            console.error("Error fetching report data: ", error);
            toast({ title: "Error", description: "No se pudo generar el informe.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };
    
    const totals = useMemo(() => {
        return reportData.reduce((acc, item) => ({
            debe: acc.debe + item.debe,
            haber: acc.haber + item.haber,
        }), { debe: 0, haber: 0 });
    }, [reportData]);
    
    const formatCurrency = (value: number) => value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });

    const handleExportPDF = () => {
        const { periodo, cuentaCodigo, todosLosPeriodos } = form.getValues();
        const cuentaNombre = cuentas.find(c => c.value === cuentaCodigo)?.label || cuentaCodigo;
        const doc = new jsPDF();
        doc.text(`Mayor Contable - ${cuentaNombre}`, 14, 16);
        doc.text(`Período: ${todosLosPeriodos ? 'Todos' : periodo}`, 14, 22);
        
        const body = reportData.map(item => [
            format(item.fecha, 'dd/MM/yyyy'),
            `${item.comprobanteTipo}-${String(item.comprobanteNumero).padStart(8, '0')}`,
            item.descripcion,
            formatCurrency(item.debe),
            formatCurrency(item.haber),
            formatCurrency(item.saldo),
        ]);
        
        body.unshift(['', 'Saldo Anterior', '', '', '', formatCurrency(saldoAnterior)]);
            
        (doc as any).autoTable({
            head: [['Fecha', 'Comprobante', 'Descripción', 'Debe', 'Haber', 'Saldo']],
            body: body,
            foot: [['', '', 'TOTALES', formatCurrency(totals.debe), formatCurrency(totals.haber), formatCurrency(saldoAnterior + totals.debe - totals.haber)]],
            startY: 30,
            styles: { fontSize: 8 },
            footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' },
        });

        doc.save(`mayor-${cuentaCodigo}-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.pdf`);
    };

    const handleExportExcel = () => {
       const { periodo, cuentaCodigo, todosLosPeriodos } = form.getValues();
        const dataToExport = [
            { 'Fecha': '', 'Comprobante': 'Saldo Anterior', 'Descripción': '', 'Debe': '', 'Haber': '', 'Saldo': saldoAnterior },
            ...reportData.map(item => ({
                'Fecha': format(item.fecha, 'dd/MM/yyyy'),
                'Comprobante': `${item.comprobanteTipo}-${String(item.comprobanteNumero).padStart(8, '0')}`,
                'Descripción': item.descripcion,
                'Debe': item.debe,
                'Haber': item.haber,
                'Saldo': item.saldo,
            })),
            { 'Fecha': '', 'Comprobante': '', 'Descripción': 'TOTALES', 'Debe': totals.debe, 'Haber': totals.haber, 'Saldo': saldoAnterior + totals.debe - totals.haber }
        ];
        
        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Libro Mayor');
        XLSX.writeFile(workbook, `mayor-${cuentaCodigo}-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.xlsx`);
    };

    const watchTodosLosPeriodos = form.watch("todosLosPeriodos");
    const watchAjustar = form.watch("ajustarPorInflacion");

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Mayor Contable</h1>
      
      <Card>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <CardHeader>
                    <CardTitle>Generar Informe</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-end">
                    <FormField control={form.control} name="cuentaCodigo" render={({ field }) => (<FormItem><FormLabel>Cuenta Contable</FormLabel><FormControl><Combobox options={cuentas} value={field.value} onChange={field.onChange} placeholder="Seleccione una cuenta..." notfoundtext="No se encontró la cuenta." disabled={loadingCuentas} /></FormControl><FormMessage /></FormItem>)} />
                    <FormField control={form.control} name="periodo" render={({ field }) => (<FormItem><FormLabel>Período</FormLabel><FormControl><PeriodoInput value={field.value} onChange={field.onChange} disabled={watchTodosLosPeriodos} /></FormControl><FormMessage /></FormItem>)} />
                    <div className="flex flex-col gap-2 pt-2">
                        <FormField control={form.control} name="todosLosPeriodos" render={({ field }) => (<FormItem className="flex flex-row items-center space-x-3 space-y-0 h-10"><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl><FormLabel>Incluir todos los períodos</FormLabel></FormItem>)} />
                         <FormField control={form.control} name="ajustarPorInflacion" render={({ field }) => (<FormItem className="flex flex-row items-center space-x-3 space-y-0 h-10"><FormControl><Checkbox checked={field.value} onCheckedChange={field.onChange} /></FormControl><FormLabel>Ajustar por Inflación</FormLabel></FormItem>)} />
                    </div>
                     {watchAjustar && (
                        <FormField control={form.control} name="periodoAjuste" render={({ field }) => (<FormItem><FormLabel>Ajustar al Período</FormLabel><FormControl><PeriodoInput value={field.value || ""} onChange={field.onChange} required /></FormControl><FormMessage /></FormItem>)} />
                    )}
                </CardContent>
                <CardFooter>
                    <Button type="submit" loading={loading}>Generar Informe</Button>
                </CardFooter>
            </form>
        </Form>
      </Card>
      
      {showReport && (
        <Card>
            <CardHeader className="flex flex-row items-center justify-between">
                <CardTitle>
                    Mayor Contable - Período {form.watch('todosLosPeriodos') ? 'Todos' : form.watch('periodo')}
                    {form.watch('ajustarPorInflacion') && ` (Ajustado a ${form.watch('periodoAjuste')})`}
                </CardTitle>
                <div className="flex gap-2">
                    <Button onClick={handleExportPDF} variant="outline" size="sm" disabled={reportData.length === 0 && saldoAnterior === 0}><FileText className="mr-2 h-4 w-4" />PDF</Button>
                    <Button onClick={handleExportExcel} variant="outline" size="sm" disabled={reportData.length === 0 && saldoAnterior === 0}><FileDown className="mr-2 h-4 w-4" />Excel</Button>
                </div>
            </CardHeader>
            <CardContent>
                {loading ? <Loader /> : (
                <ScrollArea className="h-[500px] w-full">
                    <Table>
                        <TableHeader className="sticky top-0 bg-background">
                            <TableRow>
                                <TableHead>Fecha</TableHead>
                                <TableHead>Comprobante</TableHead>
                                <TableHead>Descripción</TableHead>
                                <TableHead className="text-right">Debe</TableHead>
                                <TableHead className="text-right">Haber</TableHead>
                                <TableHead className="text-right">Saldo</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            <TableRow>
                                <TableCell colSpan={5} className="text-right font-semibold">Saldo Anterior</TableCell>
                                <TableCell className="text-right font-mono font-bold">{formatCurrency(saldoAnterior)}</TableCell>
                            </TableRow>
                            {reportData.map((item, index) => (
                                <TableRow key={index}>
                                    <TableCell>{format(item.fecha, 'dd/MM/yyyy')}</TableCell>
                                    <TableCell>{item.comprobanteTipo}-{String(item.comprobanteNumero).padStart(8, '0')}</TableCell>
                                    <TableCell>{item.descripcion}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.debe)}</TableCell>
                                    <TableCell className="text-right font-mono text-destructive">{formatCurrency(item.haber)}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{formatCurrency(item.saldo)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                         <TableFooter>
                            <TableRow className="bg-muted/50">
                                <TableCell colSpan={3} className="text-right font-bold text-lg">TOTALES</TableCell>
                                <TableCell className="text-right font-mono font-bold text-lg">{formatCurrency(totals.debe)}</TableCell>
                                <TableCell className="text-right font-mono font-bold text-lg">{formatCurrency(totals.haber)}</TableCell>
                                <TableCell className="text-right font-mono font-bold text-lg">{formatCurrency(saldoAnterior + totals.debe - totals.haber)}</TableCell>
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
