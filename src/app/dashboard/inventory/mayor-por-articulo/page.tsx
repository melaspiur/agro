"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, DocumentData, Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { PeriodoInput } from "@/components/periodo-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileDown, FileText } from "lucide-react";
import { Combobox, ComboboxOption } from "@/components/ui/combobox";
import type { Articulo } from "@/components/articulo-form-dialog";
import { fetchDocsInBatches } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";

type ReportData = {
    fecha: Date;
    comprobanteNumero: string;
    comprobanteTipo: string;
    terceroNombre: string;
    entrada: number;
    salida: number;
    saldo: number;
}

const formSchema = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato del período debe ser MM/AAAA"),
  articuloId: z.string().min(1, "Debes seleccionar un artículo."),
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

export default function MayorPorArticuloPage() {
    const { toast } = useToast();
    const [reportData, setReportData] = useState<ReportData[]>([]);
    const [loading, setLoading] = useState(false);
    const [showReport, setShowReport] = useState(false);
    const [articulos, setArticulos] = useState<ComboboxOption[]>([]);
    const [loadingArticulos, setLoadingArticulos] = useState(true);

    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            periodo: format(new Date(), "MM/yyyy"),
            articuloId: "",
            todosLosPeriodos: false,
        },
    });

    const fetchArticulos = useCallback(async () => {
        try {
            const querySnapshot = await getDocs(collection(db, "articulos"));
            const articulosList = querySnapshot.docs
                .map(doc => ({id: doc.id, ...doc.data()} as Articulo))
                .sort((a,b) => a.codigo.localeCompare(b.codigo))
                .map(a => ({ value: a.id, label: `${a.codigo} - ${a.nombre}` }));
            setArticulos(articulosList);
        } catch (error) {
             toast({ title: "Error", description: "No se pudieron cargar los artículos.", variant: "destructive" });
        } finally {
            setLoadingArticulos(false);
        }
    }, [toast]);

    useEffect(() => {
        fetchArticulos();
    }, [fetchArticulos]);

    const onSubmit = async (data: FormData) => {
        setLoading(true);
        setShowReport(true);
        setReportData([]);
        try {
            const selectedArticulo = articulos.find(a => a.value === data.articuloId);
            if (!selectedArticulo) {
                toast({ title: "Error", description: "Artículo no encontrado.", variant: "destructive" });
                setLoading(false);
                return;
            }

            // Fetch compras
            const comprasQuery = data.todosLosPeriodos 
                ? collection(db, "ComprobanteCompra") 
                : query(collection(db, "ComprobanteCompra"), where("periodo", "==", data.periodo));
            const comprasSnap = await getDocs(comprasQuery);
            const compraIds = comprasSnap.docs.map(doc => doc.id);

            const detallesCompraList: any[] = [];
            if(compraIds.length > 0) {
                const detallesCompraQuery = query(collection(db, "DetalleCompra"), where("compraId", "in", compraIds), where("articuloId", "==", data.articuloId));
                const detallesCompraSnap = await getDocs(detallesCompraQuery);
                detallesCompraSnap.forEach(doc => {
                    const detalle = doc.data();
                    const compra = comprasSnap.docs.find(c => c.id === detalle.compraId)?.data();
                    if(compra) {
                        detallesCompraList.push({ ...detalle, ...compra });
                    }
                });
            }

            // Fetch ventas
            const ventasQuery = data.todosLosPeriodos 
                ? collection(db, "ComprobanteVenta") 
                : query(collection(db, "ComprobanteVenta"), where("periodo", "==", data.periodo));
            const ventasSnap = await getDocs(ventasQuery);
            const ventaIds = ventasSnap.docs.map(doc => doc.id);
            
            const detallesVentaList: any[] = [];
            if(ventaIds.length > 0) {
                const detallesVentaQuery = query(collection(db, "DetalleVenta"), where("ventaId", "in", ventaIds), where("articuloId", "==", data.articuloId));
                const detallesVentaSnap = await getDocs(detallesVentaQuery);
                detallesVentaSnap.forEach(doc => {
                    const detalle = doc.data();
                    const venta = ventasSnap.docs.find(v => v.id === detalle.ventaId)?.data();
                     if(venta) {
                        detallesVentaList.push({ ...detalle, ...venta });
                    }
                });
            }
            
            const combined = [
                ...detallesCompraList.map(item => ({
                    fecha: (item.fecha as Timestamp).toDate(),
                    comprobanteNumero: item.numero,
                    comprobanteTipo: item.tipoComprobanteNombre,
                    terceroNombre: item.proveedorNombre,
                    entrada: item.cantidad,
                    salida: 0,
                })),
                 ...detallesVentaList.map(item => ({
                    fecha: (item.fecha as Timestamp).toDate(),
                    comprobanteNumero: item.numero,
                    comprobanteTipo: item.tipoComprobanteNombre,
                    terceroNombre: item.clienteNombre,
                    entrada: 0,
                    salida: item.cantidad,
                }))
            ].sort((a, b) => a.fecha.getTime() - b.fecha.getTime());

            let saldoAcumulado = 0;
            const finalList = combined.map(item => {
                saldoAcumulado += item.entrada - item.salida;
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
    
    const handleExportPDF = () => {
        const doc = new jsPDF();
        const { periodo, articuloId, todosLosPeriodos } = form.getValues();
        const articuloLabel = articulos.find(a => a.value === articuloId)?.label || articuloId;
        doc.text(`Mayor por Artículo - ${articuloLabel}`, 14, 16);
        doc.text(`Período: ${todosLosPeriodos ? 'Todos' : periodo}`, 14, 22);
        
        (doc as any).autoTable({
            head: [['Fecha', 'Comprobante', 'Tercero', 'Entrada', 'Salida', 'Saldo']],
            body: reportData.map(item => [
                format(item.fecha, 'dd/MM/yyyy'),
                `${item.comprobanteTipo} ${item.comprobanteNumero}`,
                item.terceroNombre,
                item.entrada.toLocaleString('es-AR'),
                item.salida.toLocaleString('es-AR'),
                item.saldo.toLocaleString('es-AR'),
            ]),
            startY: 30,
            styles: { fontSize: 8 },
        });

        doc.save(`mayor-articulo-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.pdf`);
    };

    const handleExportExcel = () => {
        const { periodo, articuloId, todosLosPeriodos } = form.getValues();
         const articuloLabel = articulos.find(a => a.value === articuloId)?.label || articuloId;
        const dataToExport = reportData.map(item => ({
            'Fecha': format(item.fecha, 'dd/MM/yyyy'),
            'Comprobante': `${item.comprobanteTipo} ${item.comprobanteNumero}`,
            'Tercero': item.terceroNombre,
            'Entrada': item.entrada,
            'Salida': item.salida,
            'Saldo': item.saldo,
        }));
        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Mayor Artículo');
        XLSX.writeFile(workbook, `mayor-articulo-${articuloLabel}-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.xlsx`);
    };

  const watchTodosLosPeriodos = form.watch("todosLosPeriodos");

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Mayor por Artículo</h1>
      
      <Card>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <CardHeader>
                    <CardTitle>Generar Informe</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-end">
                    <FormField
                        control={form.control}
                        name="articuloId"
                        render={({ field }) => (
                            <FormItem><FormLabel>Artículo</FormLabel><FormControl>
                               <Combobox
                                    options={articulos}
                                    value={field.value}
                                    onChange={field.onChange}
                                    placeholder="Seleccione un artículo..."
                                    notfoundtext="No se encontró el artículo."
                                    disabled={loadingArticulos}
                                />
                            </FormControl><FormMessage /></FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="periodo"
                        render={({ field }) => (
                            <FormItem><FormLabel>Período</FormLabel><FormControl>
                                <PeriodoInput value={field.value} onChange={field.onChange} disabled={watchTodosLosPeriodos}/>
                            </FormControl><FormMessage /></FormItem>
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
                    Movimientos del Artículo - Período: {form.watch('todosLosPeriodos') ? 'Todos' : form.watch('periodo')}
                </CardTitle>
                <div className="flex gap-2">
                    <Button onClick={handleExportPDF} variant="outline" size="sm" disabled={reportData.length === 0}><FileText className="mr-2 h-4 w-4" />PDF</Button>
                    <Button onClick={handleExportExcel} variant="outline" size="sm" disabled={reportData.length === 0}><FileDown className="mr-2 h-4 w-4" />Excel</Button>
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
                                <TableHead>Tercero</TableHead>
                                <TableHead className="text-right">Entrada</TableHead>
                                <TableHead className="text-right">Salida</TableHead>
                                <TableHead className="text-right">Saldo</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {reportData.map((item, index) => (
                                <TableRow key={index}>
                                    <TableCell>{format(item.fecha, 'dd/MM/yyyy')}</TableCell>
                                    <TableCell>{item.comprobanteTipo} {item.comprobanteNumero}</TableCell>
                                    <TableCell>{item.terceroNombre}</TableCell>
                                    <TableCell className="text-right font-mono">{item.entrada > 0 ? item.entrada.toLocaleString('es-AR') : ''}</TableCell>
                                    <TableCell className="text-right font-mono text-destructive">{item.salida > 0 ? item.salida.toLocaleString('es-AR') : ''}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{item.saldo.toLocaleString('es-AR')}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </ScrollArea>
                )}
            </CardContent>
        </Card>
      )}

    </div>
  );
}
