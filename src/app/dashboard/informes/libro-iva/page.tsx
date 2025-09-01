
"use client";

import React, { useState, useMemo } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, Timestamp } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import { format } from "date-fns";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';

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
import { useCompany } from "@/context/company-context";

type ReportData = {
    fecha: Timestamp;
    razonSocial: string;
    cuit: string;
    tipoComprobante: string;
    numeroComprobante: string;
    netoGravado: number;
    iva: number;
    exento: number;
    percepciones: number;
    total: number;
}

const formSchema = z.object({
  tipo: z.enum(["compras", "ventas"], {
    required_error: "Debes seleccionar un tipo de informe.",
  }),
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato del período debe ser MM/AAAA"),
});

type FormData = z.infer<typeof formSchema>;

export default function LibroIvaPage() {
    const { toast } = useToast();
    const [reportData, setReportData] = useState<ReportData[]>([]);
    const [loading, setLoading] = useState(false);
    const [showReport, setShowReport] = useState(false);
    const { company } = useCompany();

    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            tipo: "compras",
            periodo: format(new Date(), "MM/yyyy"),
        },
    });

    const onSubmit = async (data: FormData) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoading(true);
        setShowReport(true);
        setReportData([]);
        try {
            const collectionName = data.tipo === 'compras' ? 'ComprobanteCompra' : 'ComprobanteVenta';
            const razonSocialField = data.tipo === 'compras' ? 'proveedorNombre' : 'clienteNombre';
            const cuitField = data.tipo === 'compras' ? 'proveedorCuit' : 'clienteCuit';
            
            const q = query(collection(db, collectionName), where("periodo", "==", data.periodo));
            const querySnapshot = await getDocs(q);

            if (querySnapshot.empty) {
                 toast({
                    title: "Sin resultados",
                    description: `No se encontraron comprobantes para el período ${data.periodo}.`,
                });
            }

            const dataList = querySnapshot.docs.map(doc => {
                const docData = doc.data();
                return {
                    fecha: docData.fecha,
                    razonSocial: docData[razonSocialField],
                    cuit: docData[cuitField],
                    tipoComprobante: docData.tipoComprobanteNombre,
                    numeroComprobante: docData.numero,
                    netoGravado: docData.totalGravado || 0,
                    iva: docData.totalIva || 0,
                    exento: docData.totalExento || 0,
                    percepciones: data.tipo === 'compras' ? (docData.totalPercepciones || 0) : (docData.totalRetenciones || 0),
                    total: docData.totalComprobante || 0,
                }
            }).sort((a,b) => a.fecha.toMillis() - b.fecha.toMillis());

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
    
    const totals = useMemo(() => {
        return reportData.reduce((acc, item) => ({
            netoGravado: acc.netoGravado + item.netoGravado,
            iva: acc.iva + item.iva,
            exento: acc.exento + item.exento,
            percepciones: acc.percepciones + item.percepciones,
            total: acc.total + item.total,
        }), { netoGravado: 0, iva: 0, exento: 0, percepciones: 0, total: 0 });
    }, [reportData]);
    
    const formatCurrency = (value: number) => {
        return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    }

    const handleExportPDF = () => {
        const doc = new jsPDF();
        const tipo = form.getValues('tipo');
        const periodo = form.getValues('periodo');
        doc.text(`Libro de IVA ${tipo === 'compras' ? 'Compras' : 'Ventas'} - Período ${periodo}`, 14, 16);
        
        const head = [['Fecha', 'Comprobante', 'Razón Social', 'CUIT', 'Neto Gravado', 'IVA', 'Exento', 'Percepciones', 'Total']];
        const body = reportData.map(item => [
            format(item.fecha.toDate(), 'dd/MM/yyyy'),
            `${item.tipoComprobante} ${item.numeroComprobante}`,
            item.razonSocial,
            item.cuit,
            formatCurrency(item.netoGravado),
            formatCurrency(item.iva),
            formatCurrency(item.exento),
            formatCurrency(item.percepciones),
            formatCurrency(item.total),
        ]);
        
        body.push([
            '', '', '', 'TOTALES', 
            formatCurrency(totals.netoGravado),
            formatCurrency(totals.iva),
            formatCurrency(totals.exento),
            formatCurrency(totals.percepciones),
            formatCurrency(totals.total),
        ]);

        (doc as any).autoTable({
            head,
            body,
            startY: 20,
            styles: { fontSize: 8 },
            headStyles: { fillColor: [22, 163, 74] },
            footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' },
            bodyStyles: { minCellHeight: 4 },
        });

        doc.save(`libro-iva-${tipo}-${periodo.replace('/', '-')}.pdf`);
    };

    const handleExportExcel = () => {
        const tipo = form.getValues('tipo');
        const periodo = form.getValues('periodo');

        const dataToExport = reportData.map(item => ({
            'Fecha': format(item.fecha.toDate(), 'dd/MM/yyyy'),
            'Tipo Comprobante': item.tipoComprobante,
            'Número': item.numeroComprobante,
            'Razón Social': item.razonSocial,
            'CUIT': item.cuit,
            'Neto Gravado': item.netoGravado,
            'IVA': item.iva,
            'Exento': item.exento,
            'Percepciones': item.percepciones,
            'Total': item.total,
        }));
        
        dataToExport.push({
            'Fecha': '', 'Tipo Comprobante': '', 'Número': '', 'Razón Social': 'TOTALES', 'CUIT': '',
            'Neto Gravado': totals.netoGravado,
            'IVA': totals.iva,
            'Exento': totals.exento,
            'Percepciones': totals.percepciones,
            'Total': totals.total,
        });

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Libro IVA');
        XLSX.writeFile(workbook, `libro-iva-${tipo}-${periodo.replace('/', '-')}.xlsx`);
    };

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Libro de IVA</h1>
      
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
                            <FormLabel>Tipo de Libro</FormLabel>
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
                                <PeriodoInput value={field.value} onChange={field.onChange} />
                            </FormControl>
                            <FormMessage />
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
                    Libro de IVA {form.watch('tipo') === 'compras' ? 'Compras' : 'Ventas'} - Período {form.watch('periodo')}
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
                                <TableHead>Fecha</TableHead>
                                <TableHead>Comprobante</TableHead>
                                <TableHead>Razón Social</TableHead>
                                <TableHead>CUIT</TableHead>
                                <TableHead className="text-right">Neto Gravado</TableHead>
                                <TableHead className="text-right">IVA</TableHead>
                                <TableHead className="text-right">Exento</TableHead>
                                <TableHead className="text-right">Percepciones</TableHead>
                                <TableHead className="text-right">Total</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {reportData.map((item, index) => (
                                <TableRow key={index}>
                                    <TableCell>{format(item.fecha.toDate(), 'dd/MM/yyyy')}</TableCell>
                                    <TableCell>{item.tipoComprobante} {item.numeroComprobante}</TableCell>
                                    <TableCell>{item.razonSocial}</TableCell>
                                    <TableCell>{item.cuit}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.netoGravado)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.iva)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.exento)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.percepciones)}</TableCell>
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
                                <TableCell className="w-[60%] text-right text-lg">TOTALES</TableCell>
                                <TableCell className="text-right font-mono">{formatCurrency(totals.netoGravado)}</TableCell>
                                <TableCell className="text-right font-mono">{formatCurrency(totals.iva)}</TableCell>
                                <TableCell className="text-right font-mono">{formatCurrency(totals.exento)}</TableCell>
                                <TableCell className="text-right font-mono">{formatCurrency(totals.percepciones)}</TableCell>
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
