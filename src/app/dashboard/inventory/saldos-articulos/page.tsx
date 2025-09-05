
"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, DocumentData, documentId } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { PeriodoInput } from "@/components/periodo-input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import Loader from "@/components/loader";
import { ScrollArea } from "@/components/ui/scroll-area";
import { FileDown, FileText } from "lucide-react";
import { fetchDocsInBatches } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { useCompany } from "@/context/company-context";
import { Combobox } from "@/components/ui/combobox";
import type { Almacen } from "@/components/almacen-form-dialog";
import type { Categoria } from "@/components/categoria-form-dialog";
import { Articulo } from "@/components/articulo-form-dialog";


type ReportData = {
    articuloId: string;
    articuloCodigo: string;
    articuloNombre: string;
    entradas: number;
    salidas: number;
    saldo: number;
    valorEntradas: number;
    valorSalidas: number;
    valorSaldo: number;
}

const formSchema = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato del período debe ser MM/AAAA"),
  todosLosPeriodos: z.boolean().default(false),
  valorizado: z.boolean().default(false),
  almacenId: z.string().optional(),
  categoriaId: z.string().optional(),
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

export default function SaldosArticulosPage() {
    const { toast } = useToast();
    const [reportData, setReportData] = useState<ReportData[]>([]);
    const [loading, setLoading] = useState(false);
    const [showReport, setShowReport] = useState(false);
    const { company } = useCompany();
    const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
    const [loadingAlmacenes, setLoadingAlmacenes] = useState(true);
    const [categorias, setCategorias] = useState<Categoria[]>([]);
    const [loadingCategorias, setLoadingCategorias] = useState(true);

    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            periodo: format(new Date(), "MM/yyyy"),
            todosLosPeriodos: false,
            valorizado: false,
            almacenId: "",
            categoriaId: "",
        },
    });
    
    const fetchDependencies = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoadingAlmacenes(true);
        setLoadingCategorias(true);
        try {
            const [almacenesSnap, categoriasSnap] = await Promise.all([
                getDocs(collection(db, "almacenes")),
                getDocs(collection(db, "categorias"))
            ]);
            setAlmacenes(almacenesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Almacen)).sort((a,b) => a.codigo - b.codigo));
            setCategorias(categoriasSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Categoria)).sort((a,b) => a.codigo - b.codigo));
        } catch (error) {
            toast({ title: "Error", description: "No se pudieron cargar los filtros.", variant: "destructive" });
        } finally {
            setLoadingAlmacenes(false);
            setLoadingCategorias(false);
        }
    }, [company, toast]);
    
    useEffect(() => {
        fetchDependencies();
    }, [fetchDependencies]);


    const onSubmit = async (data: FormData) => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoading(true);
        setShowReport(true);
        setReportData([]);
        try {
            const saldos: Record<string, Omit<ReportData, 'articuloId'>> = {};
            
            let articulosQuery = collection(db, "articulos");
            if (data.categoriaId) {
                articulosQuery = query(articulosQuery, where("categoriaId", "==", data.categoriaId));
            }
            const articulosSnap = await getDocs(articulosQuery);
            const articulosFiltrados = articulosSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Articulo));
            const articulosFiltradosIds = articulosFiltrados.map(a => a.id!);
            
            if (articulosFiltradosIds.length === 0) {
                toast({ title: "Sin Artículos", description: "No se encontraron artículos para la categoría seleccionada."});
                setLoading(false);
                return;
            }

            articulosFiltrados.forEach(art => {
                saldos[art.id!] = { articuloCodigo: art.codigo, articuloNombre: art.nombre, entradas: 0, salidas: 0, saldo: 0, valorEntradas: 0, valorSalidas: 0, valorSaldo: 0 };
            });

            // Compras (Entradas)
            const comprasQuery = data.todosLosPeriodos 
                ? collection(db, "ComprobanteCompra") 
                : query(collection(db, "ComprobanteCompra"), where("periodo", "==", data.periodo));
            const comprasSnap = await getDocs(comprasQuery);

            if (!comprasSnap.empty) {
                const compraIds = comprasSnap.docs.map(doc => doc.id);
                let baseQuery = query(collection(db, 'DetalleCompra'), where('articuloId', 'in', articulosFiltradosIds));
                 if (data.almacenId) {
                    baseQuery = query(baseQuery, where('almacenId', '==', data.almacenId));
                }
                
                const detallesCompraDocs = await fetchDocsInBatches(compraIds, 'DetalleCompra', 'compraId', db);

                detallesCompraDocs.forEach(doc => {
                    const detalle = doc.data();
                    if (detalle.articuloId && saldos[detalle.articuloId] && (!data.almacenId || detalle.almacenId === data.almacenId)) {
                        saldos[detalle.articuloId].entradas += detalle.cantidad || 0;
                        saldos[detalle.articuloId].valorEntradas += (detalle.cantidad || 0) * (detalle.unitario || 0);
                    }
                });
            }

            // Ventas (Salidas)
            const ventasQuery = data.todosLosPeriodos 
                ? collection(db, "ComprobanteVenta") 
                : query(collection(db, "ComprobanteVenta"), where("periodo", "==", data.periodo));
            const ventasSnap = await getDocs(ventasQuery);
            
            if (!ventasSnap.empty) {
                const ventaIds = ventasSnap.docs.map(doc => doc.id);
                const detallesVentaDocs = await fetchDocsInBatches(ventaIds, 'DetalleVenta', 'ventaId', db);
                
                detallesVentaDocs.forEach(doc => {
                    const detalle = doc.data();
                     if (detalle.articuloId && saldos[detalle.articuloId] && articulosFiltradosIds.includes(detalle.articuloId) && (!data.almacenId || detalle.almacenId === data.almacenId)) {
                        saldos[detalle.articuloId].salidas += detalle.cantidad || 0;
                         saldos[detalle.articuloId].valorSalidas += (detalle.cantidad || 0) * (detalle.unitario || 0);
                    }
                });
            }
            
            const dataList = Object.entries(saldos).map(([id, data]) => ({
                articuloId: id,
                ...data,
                saldo: data.entradas - data.salidas,
                valorSaldo: data.valorEntradas - data.valorSalidas,
            }))
            .filter(item => item.entradas !== 0 || item.salidas !== 0)
            .sort((a,b) => a.articuloCodigo.localeCompare(b.articuloCodigo));
            
            setReportData(dataList);
            
            if(dataList.length === 0) {
                 toast({ title: "Sin resultados", description: `No se encontraron movimientos de artículos para los filtros seleccionados.` });
            }

        } catch (error) {
            console.error("Error fetching report data: ", error);
            toast({ title: "Error", description: "No se pudo generar el informe.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };
    
    const formatNumber = (value: number) => {
        return value.toLocaleString('es-AR');
    }
    const formatCurrency = (value: number) => {
        return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    }

    const totals = useMemo(() => {
        return reportData.reduce((acc, item) => ({
            entradas: acc.entradas + (item.entradas || 0),
            salidas: acc.salidas + (item.salidas || 0),
            saldo: acc.saldo + (item.saldo || 0),
            valorEntradas: acc.valorEntradas + (item.valorEntradas || 0),
            valorSalidas: acc.valorSalidas + (item.valorSalidas || 0),
            valorSaldo: acc.valorSaldo + (item.valorSaldo || 0),
        }), { entradas: 0, salidas: 0, saldo: 0, valorEntradas: 0, valorSalidas: 0, valorSaldo: 0 });
    }, [reportData]);


    const handleExportPDF = () => {
        const doc = new jsPDF({ orientation: watchValorizado ? 'landscape' : 'portrait' });
        const { periodo, todosLosPeriodos, valorizado } = form.getValues();
        doc.text(`Saldos por Artículo - Período ${todosLosPeriodos ? 'Todos' : periodo}`, 14, 16);
        
        let head: string[][] = [];
        let body: any[][] = [];

        if(valorizado) {
            head = [['Código', 'Artículo', 'Entradas', 'Salidas', 'Saldo', 'V. Entradas', 'V. Salidas', 'V. Saldo']];
            body = reportData.map(item => [
                item.articuloCodigo,
                item.articuloNombre,
                formatNumber(item.entradas),
                formatNumber(item.salidas),
                formatNumber(item.saldo),
                formatCurrency(item.valorEntradas),
                formatCurrency(item.valorSalidas),
                formatCurrency(item.valorSaldo),
            ]);
        } else {
             head = [['Código', 'Artículo', 'Entradas', 'Salidas', 'Saldo Final']];
             body = reportData.map(item => [
                item.articuloCodigo,
                item.articuloNombre,
                formatNumber(item.entradas),
                formatNumber(item.salidas),
                formatNumber(item.saldo),
            ]);
        }

        (doc as any).autoTable({
            head: head,
            body: body,
            startY: 20,
             styles: { fontSize: 8 },
        });

        doc.save(`saldos-articulos-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.pdf`);
    };

    const handleExportExcel = () => {
        const { periodo, todosLosPeriodos, valorizado } = form.getValues();
        
        let dataToExport;
        if(valorizado) {
             dataToExport = reportData.map(item => ({
                'Código': item.articuloCodigo,
                'Artículo': item.articuloNombre,
                'Entradas': item.entradas,
                'Salidas': item.salidas,
                'Saldo Final': item.saldo,
                'Valor Entradas': item.valorEntradas,
                'Valor Salidas': item.valorSalidas,
                'Valor Saldo': item.valorSaldo,
            }));
        } else {
            dataToExport = reportData.map(item => ({
                'Código': item.articuloCodigo,
                'Artículo': item.articuloNombre,
                'Entradas': item.entradas,
                'Salidas': item.salidas,
                'Saldo Final': item.saldo,
            }));
        }

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Saldos Artículos');
        XLSX.writeFile(workbook, `saldos-articulos-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.xlsx`);
    };
    
    const watchTodosLosPeriodos = form.watch("todosLosPeriodos");
    const watchValorizado = form.watch("valorizado");
    const watchAlmacenId = form.watch("almacenId");
    const watchCategoriaId = form.watch("categoriaId");

    const selectedAlmacenName = useMemo(() => {
        if (!watchAlmacenId) return "Todos";
        const almacen = almacenes.find(a => a.id === watchAlmacenId);
        return almacen ? `${almacen.codigo} - ${almacen.nombre}` : "Todos";
    }, [watchAlmacenId, almacenes]);

    const selectedCategoriaName = useMemo(() => {
        if (!watchCategoriaId) return "Todas";
        const categoria = categorias.find(c => c.id === watchCategoriaId);
        return categoria ? `${categoria.codigo} - ${categoria.nombre}` : "Todas";
    }, [watchCategoriaId, categorias]);

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Saldos por Artículo</h1>
      
      <Card>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <CardHeader>
                    <CardTitle>Generar Informe</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 items-end">
                     <FormField
                        control={form.control}
                        name="almacenId"
                        render={({ field }) => (
                            <FormItem>
                            <FormLabel>Almacén</FormLabel>
                            <FormControl>
                               <Combobox
                                    options={almacenes.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))}
                                    value={field.value}
                                    onChange={field.onChange}
                                    placeholder={loadingAlmacenes ? "Cargando..." : "Todos los Almacenes"}
                                    notfoundtext="No se encontraron almacenes."
                                    disabled={loadingAlmacenes}
                                />
                            </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="categoriaId"
                        render={({ field }) => (
                            <FormItem>
                            <FormLabel>Categoría</FormLabel>
                            <FormControl>
                               <Combobox
                                    options={categorias.map(c => ({ value: c.id!, label: `${c.codigo} - ${c.nombre}` }))}
                                    value={field.value}
                                    onChange={field.onChange}
                                    placeholder={loadingCategorias ? "Cargando..." : "Todas las Categorías"}
                                    notfoundtext="No se encontraron categorías."
                                    disabled={loadingCategorias}
                                />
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
                                Todos los períodos
                                </FormLabel>
                            </div>
                            </FormItem>
                        )}
                        />
                    <FormField
                        control={form.control}
                        name="valorizado"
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
                                Valorizado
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
                <div>
                    <CardTitle>
                        Saldos por Artículo
                    </CardTitle>
                    <p className="text-sm text-muted-foreground mt-1">
                        Período: {form.watch('todosLosPeriodos') ? 'Todos' : form.watch('periodo')} | Almacén: {selectedAlmacenName} | Categoría: {selectedCategoriaName}
                    </p>
                </div>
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
                                <TableHead>Artículo</TableHead>
                                <TableHead className="text-right">Entradas</TableHead>
                                <TableHead className="text-right">Salidas</TableHead>
                                <TableHead className="text-right">Saldo Final</TableHead>
                                {watchValorizado && <TableHead className="text-right">Valor Entradas</TableHead>}
                                {watchValorizado && <TableHead className="text-right">Valor Salidas</TableHead>}
                                {watchValorizado && <TableHead className="text-right">Valor Saldo</TableHead>}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {reportData.map((item, index) => (
                                <TableRow key={index}>
                                    <TableCell>{item.articuloCodigo}</TableCell>
                                    <TableCell>{item.articuloNombre}</TableCell>
                                    <TableCell className="text-right font-mono">{formatNumber(item.entradas)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatNumber(item.salidas)}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{formatNumber(item.saldo)}</TableCell>
                                    {watchValorizado && <TableCell className="text-right font-mono">{formatCurrency(item.valorEntradas)}</TableCell>}
                                    {watchValorizado && <TableCell className="text-right font-mono">{formatCurrency(item.valorSalidas)}</TableCell>}
                                    {watchValorizado && <TableCell className="text-right font-mono font-bold">{formatCurrency(item.valorSaldo)}</TableCell>}
                                </TableRow>
                            ))}
                        </TableBody>
                        <TableFooter>
                            <TableRow>
                                <TableCell colSpan={2} className="text-right font-bold">TOTALES</TableCell>
                                <TableCell className="text-right font-mono font-bold">{formatNumber(totals.entradas)}</TableCell>
                                <TableCell className="text-right font-mono font-bold">{formatNumber(totals.salidas)}</TableCell>
                                <TableCell className="text-right font-mono font-bold">{formatNumber(totals.saldo)}</TableCell>
                                {watchValorizado && (
                                    <>
                                    <TableCell className="text-right font-mono font-bold">{formatCurrency(totals.valorEntradas)}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{formatCurrency(totals.valorSalidas)}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{formatCurrency(totals.valorSaldo)}</TableCell>
                                    </>
                                )}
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

