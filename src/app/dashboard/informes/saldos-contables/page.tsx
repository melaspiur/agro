
"use client";

import React, { useState, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, DocumentData } from "firebase/firestore";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { PeriodoInput } from "@/components/periodo-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileDown, FileText } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useCompany } from "@/context/company-context";
import { getFirebaseInstances } from "@/lib/firebase";
import { fetchDocsInBatches } from "@/lib/utils";

type ReportData = {
    cuentaCodigo: string;
    cuentaNombre: string;
    totalGravado: number;
    totalExento: number;
    total: number;
}

const formSchema = z.object({
  tipo: z.enum(["compras", "ventas"], {
    required_error: "Debes seleccionar un tipo de informe.",
  }),
  periodo: z.string(),
  todosLosPeriodos: z.boolean().default(false),
}).refine(data => {
    if (!data.todosLosPeriodos) {
        return /^(0[1-9]|1[0-2])\/\d{4}$/.test(data.periodo);
    }
    return true;
}, {
    message: "El formato del período debe ser MM/AAAA",
    path: ["periodo"],
});


type FormData = z.infer<typeof formSchema>;

export default function SaldosContablesPage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [reportData, setReportData] = useState<ReportData[]>([]);
    const [loading, setLoading] = useState(false);
    const [showReport, setShowReport] = useState(false);

    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            tipo: "compras",
            periodo: format(new Date(), "MM/yyyy"),
            todosLosPeriodos: false,
        },
    });

    const onSubmit = async (data: FormData) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);

        setLoading(true);
        setShowReport(true);
        setReportData([]);
        try {
            const mainCollectionName = data.tipo === 'compras' ? 'ComprobanteCompra' : 'ComprobanteVenta';
            const detailCollectionName = data.tipo === 'compras' ? 'DetalleCompra' : 'DetalleVenta';
            const mainIdField = data.tipo === 'compras' ? 'compraId' : 'ventaId';

            const mainQuery = data.todosLosPeriodos
                ? collection(db, mainCollectionName)
                : query(collection(db, mainCollectionName), where("periodo", "==", data.periodo));
            
            const mainSnapshot = await getDocs(mainQuery);
            
            if (mainSnapshot.empty) {
                toast({
                    title: "Sin resultados",
                    description: `No se encontraron comprobantes para ${data.todosLosPeriodos ? 'ningún período' : `el período ${data.periodo}`}.`,
                });
                setLoading(false);
                return;
            }

            const mainIds = mainSnapshot.docs.map(doc => doc.id);
            if (mainIds.length === 0) {
                 setLoading(false);
                 setReportData([]);
                 return;
            }
            
            const detailSnapshotDocs = await fetchDocsInBatches(mainIds, detailCollectionName, mainIdField, db);

            const saldos: Record<string, Omit<ReportData, 'cuentaCodigo'>> = {};

            detailSnapshotDocs.forEach(doc => {
                const detalle = doc.data();
                const cuentaCodigo = detalle.cuentaCodigo;
                
                if (cuentaCodigo) {
                    if (!saldos[cuentaCodigo]) {
                        saldos[cuentaCodigo] = {
                            cuentaNombre: detalle.cuentaNombre,
                            totalGravado: 0,
                            totalExento: 0,
                            total: 0,
                        };
                    }

                    const gravado = (detalle.cantidad || 0) * (detalle.unitario || 0);
                    const exento = detalle.exento || 0;
                    
                    saldos[cuentaCodigo].totalGravado += gravado;
                    saldos[cuentaCodigo].totalExento += exento;
                    saldos[cuentaCodigo].total += (gravado + exento);
                }
            });

            const dataList = Object.entries(saldos).map(([codigo, data]) => ({
                cuentaCodigo: codigo,
                ...data
            })).sort((a,b) => a.cuentaCodigo.localeCompare(b.cuentaCodigo));
            
            setReportData(dataList);
            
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
    };
    
    const formatCurrency = (value: number) => {
        return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    }

    const totals = useMemo(() => {
        return reportData.reduce((acc, item) => ({
            totalGravado: acc.totalGravado + item.totalGravado,
            totalExento: acc.totalExento + item.totalExento,
            total: acc.total + item.total,
        }), { totalGravado: 0, totalExento: 0, total: 0 });
    }, [reportData]);

    const handleExportPDF = () => {
        const { tipo, periodo, todosLosPeriodos } = form.getValues();
        const doc = new jsPDF();
        doc.text(`Saldos Contables ${tipo === 'compras' ? 'Compras' : 'Ventas'} - Período ${todosLosPeriodos ? 'Todos' : periodo}`, 14, 16);
        
        const head = [['Código', 'Cuenta Contable', 'Total Gravado', 'Total Exento', 'Total']];
        const body = reportData.map(item => [
            item.cuentaCodigo,
            item.cuentaNombre,
            formatCurrency(item.totalGravado),
            formatCurrency(item.totalExento),
            formatCurrency(item.total),
        ]);

        (doc as any).autoTable({
            head,
            body,
            foot: [['', 'TOTALES', formatCurrency(totals.totalGravado), formatCurrency(totals.totalExento), formatCurrency(totals.total)]],
            startY: 20,
            styles: { fontSize: 8 },
            footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' },
        });

        doc.save(`saldos-contables-${tipo}-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.pdf`);
    };

    const handleExportExcel = () => {
        const { tipo, periodo, todosLosPeriodos } = form.getValues();

        const dataToExport = reportData.map(item => ({
            'Código': item.cuentaCodigo,
            'Cuenta Contable': item.cuentaNombre,
            'Total Gravado': item.totalGravado,
            'Total Exento': item.totalExento,
            'Total': item.total,
        }));

        dataToExport.push({
            'Código': '',
            'Cuenta Contable': 'TOTALES',
            'Total Gravado': totals.totalGravado,
            'Total Exento': totals.totalExento,
            'Total': totals.total,
        });

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Saldos Contables');
        XLSX.writeFile(workbook, `saldos-contables-${tipo}-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.xlsx`);
    };
    
    const watchTodosLosPeriodos = form.watch("todosLosPeriodos");

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Balance de Saldos Contable Provisorio</h1>
      
      <Card>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <CardHeader>
                    <CardTitle>Generar Informe</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-3 gap-6 items-end">
                    <FormField
                        control={form.control}
                        name="tipo"
                        render={({ field }) => (
                            <FormItem className="space-y-3">
                            <FormLabel>Tipo de Movimiento</FormLabel>
                            <FormControl>
                                <RadioGroup
                                onValueChange={field.onChange}
                                defaultValue={field.value}
                                className="flex space-x-4"
                                >
                                <FormItem className="flex items-center space-x-2 space-y-0">
                                    <FormControl>
                                    <RadioGroupItem value="compras" />
                                    </FormControl>
                                    <FormLabel className="font-normal">Compras</FormLabel>
                                </FormItem>
                                <FormItem className="flex items-center space-x-2 space-y-0">
                                    <FormControl>
                                    <RadioGroupItem value="ventas" />
                                    </FormControl>
                                    <FormLabel className="font-normal">Ventas</FormLabel>
                                </FormItem>
                                </RadioGroup>
                            </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="periodo"
                        render={({ field }) => (
                            <FormItem>
                            <FormLabel>Período</FormLabel>
                            <FormControl>
                                <PeriodoInput value={field.value} onChange={field.onChange} disabled={watchTodosLosPeriodos} />
                            </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                     <FormField
                        control={form.control}
                        name="todosLosPeriodos"
                        render={({ field }) => (
                            <FormItem className="flex flex-row items-center space-x-3 space-y-0 rounded-md border p-4 h-10">
                            <FormControl>
                                <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                />
                            </FormControl>
                            <div className="space-y-1 leading-none">
                                <FormLabel>
                                Incluir todos los períodos
                                </FormLabel>
                            </div>
                            </FormItem>
                        )}
                        />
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
                    Saldos Contables {form.watch('tipo') === 'compras' ? 'Compras' : 'Ventas'} - Período {form.watch('todosLosPeriodos') ? 'Todos' : form.watch('periodo')}
                </CardTitle>
                <div className="flex gap-2">
                    <Button onClick={handleExportPDF} variant="outline" size="sm" disabled={reportData.length === 0}>
                        <FileText className="mr-2 h-4 w-4" />
                        PDF
                    </Button>
                    <Button onClick={handleExportExcel} variant="outline" size="sm" disabled={reportData.length === 0}>
                        <FileDown className="mr-2 h-4 w-4" />
                        Excel
                    </Button>
                </div>
            </CardHeader>
            <CardContent>
                {loading ? <Loader /> : (
                <ScrollArea className="h-[500px] w-full">
                    <Table>
                        <TableHeader className="sticky top-0 bg-background">
                            <TableRow>
                                <TableHead>Código</TableHead>
                                <TableHead>Cuenta Contable</TableHead>
                                <TableHead className="text-right">Total Gravado</TableHead>
                                <TableHead className="text-right">Total Exento</TableHead>
                                <TableHead className="text-right">Total</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {reportData.map((item, index) => (
                                <TableRow key={index}>
                                    <TableCell>{item.cuentaCodigo}</TableCell>
                                    <TableCell>{item.cuentaNombre}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.totalGravado)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.totalExento)}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{formatCurrency(item.total)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </ScrollArea>
                )}
            </CardContent>
            <CardFooter>
                 <div className="w-full font-bold">
                    <Table>
                        <TableBody>
                            <TableRow>
                                <TableCell className="w-[30%] text-right text-lg" colSpan={2}>TOTALES</TableCell>
                                <TableCell className="text-right font-mono">{formatCurrency(totals.totalGravado)}</TableCell>
                                <TableCell className="text-right font-mono">{formatCurrency(totals.totalExento)}</TableCell>
                                <TableCell className="text-right font-mono">{formatCurrency(totals.total)}</TableCell>
                            </TableRow>
                        </TableBody>
                    </Table>
                </div>
            </CardFooter>
        </Card>
      )}

    </div>
  );
}
