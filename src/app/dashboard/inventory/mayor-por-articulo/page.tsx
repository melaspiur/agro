

"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, DocumentData, Timestamp, documentId } from "firebase/firestore";
import { getFirebaseInstances } from "@/lib/firebase";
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
import { useCompany } from "@/context/company-context";
import { Almacen } from "@/components/almacen-form-dialog";

type ReportData = {
    fecha: Date;
    comprobanteNumero: string;
    comprobanteTipo: string;
    terceroNombre: string;
    entrada: number;
    salida: number;
    saldo: number;
    unitario: number;
    totalMovimiento: number;
    saldoValorizado: number;
}

const formSchema = z.object({
  periodo: z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "El formato del período debe ser MM/AAAA"),
  articuloId: z.string().min(1, "Debes seleccionar un artículo."),
  almacenId: z.string().optional(),
  todosLosPeriodos: z.boolean().default(false),
  valorizado: z.boolean().default(false),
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
    const [almacenes, setAlmacenes] = useState<Almacen[]>([]);
    const [loadingAlmacenes, setLoadingAlmacenes] = useState(true);
    const { company } = useCompany();

    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            periodo: format(new Date(), "MM/yyyy"),
            articuloId: "",
            almacenId: "",
            todosLosPeriodos: false,
            valorizado: false,
        },
    });

    const fetchDependencies = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        setLoadingArticulos(true);
        setLoadingAlmacenes(true);
        try {
            const [articulosSnap, almacenesSnap] = await Promise.all([
                getDocs(collection(db, "articulos")),
                getDocs(collection(db, "almacenes"))
            ]);
            
            const articulosList = articulosSnap.docs
                .map(doc => ({id: doc.id, ...doc.data()} as Articulo))
                .sort((a,b) => a.codigo.localeCompare(b.codigo))
                .map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }));
            setArticulos(articulosList);
            
            setAlmacenes(almacenesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as Almacen)).sort((a,b) => a.codigo - b.codigo));

        } catch (error) {
             toast({ title: "Error", description: "No se pudieron cargar los artículos o almacenes.", variant: "destructive" });
        } finally {
            setLoadingArticulos(false);
            setLoadingAlmacenes(false);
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
            // Fetch Purchase Details
            let detallesCompraQuery = query(collection(db, "DetalleCompra"), where("articuloId", "==", data.articuloId));
            if (data.almacenId) {
                detallesCompraQuery = query(detallesCompraQuery, where("almacenId", "==", data.almacenId));
            }
            const detallesCompraSnap = await getDocs(detallesCompraQuery);

            const compraDetails = detallesCompraSnap.docs.map(doc => doc.data());
            const compraIds = [...new Set(compraDetails.map(d => d.compraId))];
            const comprasSnap = compraIds.length > 0 ? await fetchDocsInBatches(compraIds, "ComprobanteCompra", documentId(), db) : [];
            const comprasMap = new Map(comprasSnap.map(doc => [doc.id, doc.data()]));

            const movimientosCompra = compraDetails.map(detalle => {
                const compra = comprasMap.get(detalle.compraId);
                if (!compra || (!data.todosLosPeriodos && compra.periodo !== data.periodo)) return null;
                return {
                    fecha: (compra.fecha as Timestamp).toDate(),
                    comprobanteNumero: compra.numero,
                    comprobanteTipo: compra.tipoComprobanteNombre,
                    terceroNombre: compra.proveedorNombre,
                    entrada: detalle.cantidad,
                    salida: 0,
                    unitario: detalle.unitario,
                    totalMovimiento: detalle.cantidad * detalle.unitario,
                };
            }).filter(Boolean) as any[];

            // Fetch Sale Details
            let detallesVentaQuery = query(collection(db, "DetalleVenta"), where("articuloId", "==", data.articuloId));
             if (data.almacenId) {
                detallesVentaQuery = query(detallesVentaQuery, where("almacenId", "==", data.almacenId));
            }
            const detallesVentaSnap = await getDocs(detallesVentaQuery);
            
            const ventaDetails = detallesVentaSnap.docs.map(doc => doc.data());
            const ventaIds = [...new Set(ventaDetails.map(d => d.ventaId))];
            const ventasSnap = ventaIds.length > 0 ? await fetchDocsInBatches(ventaIds, "ComprobanteVenta", documentId(), db) : [];
            const ventasMap = new Map(ventasSnap.map(doc => [doc.id, doc.data()]));
            
            const movimientosVenta = ventaDetails.map(detalle => {
                const venta = ventasMap.get(detalle.ventaId);
                if (!venta || (!data.todosLosPeriodos && venta.periodo !== data.periodo)) return null;
                return {
                    fecha: (venta.fecha as Timestamp).toDate(),
                    comprobanteNumero: venta.numero,
                    comprobanteTipo: venta.tipoComprobanteNombre,
                    terceroNombre: venta.clienteNombre,
                    entrada: 0,
                    salida: detalle.cantidad,
                    unitario: detalle.unitario,
                    totalMovimiento: detalle.cantidad * detalle.unitario * -1, // Salidas restan
                };
            }).filter(Boolean) as any[];

            const combined = [...movimientosCompra, ...movimientosVenta]
                .sort((a, b) => a.fecha.getTime() - b.fecha.getTime());

            let saldoAcumulado = 0;
            let saldoValorizadoAcumulado = 0;
            const finalList = combined.map(item => {
                saldoAcumulado += item.entrada - item.salida;
                saldoValorizadoAcumulado += item.totalMovimiento;
                return { ...item, saldo: saldoAcumulado, saldoValorizado: saldoValorizadoAcumulado };
            });

            if (finalList.length === 0) {
              toast({ title: "Sin resultados", description: "No se encontraron movimientos para este artículo en el período seleccionado." });
            }

            setReportData(finalList);

        } catch (error) {
            console.error("Error fetching report data: ", error);
            toast({ title: "Error", description: "No se pudo generar el informe.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };
    
    const handleExportPDF = () => {
        const { periodo, articuloId, todosLosPeriodos, valorizado } = form.getValues();
        const articuloLabel = articulos.find(a => a.value === articuloId)?.label || articuloId;
        const doc = new jsPDF({ orientation: valorizado ? 'landscape' : 'portrait' });
        doc.text(`Mayor por Artículo - ${articuloLabel}`, 14, 16);
        doc.text(`Período: ${todosLosPeriodos ? 'Todos' : periodo}`, 14, 22);

        let head: string[][] = [];
        let body: any[][] = [];

        if (valorizado) {
            head = [['Fecha', 'Comprobante', 'Tercero', 'Entrada', 'Salida', 'Saldo', 'Unitario', 'Total Mov.', 'Saldo Valor.']];
            body = reportData.map(item => [
                format(item.fecha, 'dd/MM/yyyy'),
                `${item.comprobanteTipo} ${item.comprobanteNumero}`,
                item.terceroNombre,
                item.entrada.toLocaleString('es-AR'),
                item.salida.toLocaleString('es-AR'),
                item.saldo.toLocaleString('es-AR'),
                item.unitario.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }),
                item.totalMovimiento.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }),
                item.saldoValorizado.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' }),
            ]);
        } else {
             head = [['Fecha', 'Comprobante', 'Tercero', 'Entrada', 'Salida', 'Saldo']];
             body = reportData.map(item => [
                format(item.fecha, 'dd/MM/yyyy'),
                `${item.comprobanteTipo} ${item.comprobanteNumero}`,
                item.terceroNombre,
                item.entrada.toLocaleString('es-AR'),
                item.salida.toLocaleString('es-AR'),
                item.saldo.toLocaleString('es-AR'),
            ]);
        }
        
        (doc as any).autoTable({
            head: head,
            body: body,
            startY: 30,
            styles: { fontSize: 8 },
        });

        doc.save(`mayor-articulo-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.pdf`);
    };

    const handleExportExcel = () => {
        const { periodo, articuloId, todosLosPeriodos, valorizado } = form.getValues();
         const articuloLabel = articulos.find(a => a.value === articuloId)?.label || articuloId;
         
        let dataToExport;
        if (valorizado) {
            dataToExport = reportData.map(item => ({
                'Fecha': format(item.fecha, 'dd/MM/yyyy'),
                'Comprobante': `${item.comprobanteTipo} ${item.comprobanteNumero}`,
                'Tercero': item.terceroNombre,
                'Entrada': item.entrada,
                'Salida': item.salida,
                'Saldo': item.saldo,
                'Unitario': item.unitario,
                'Total Movimiento': item.totalMovimiento,
                'Saldo Valorizado': item.saldoValorizado
            }));
        } else {
            dataToExport = reportData.map(item => ({
                'Fecha': format(item.fecha, 'dd/MM/yyyy'),
                'Comprobante': `${item.comprobanteTipo} ${item.comprobanteNumero}`,
                'Tercero': item.terceroNombre,
                'Entrada': item.entrada,
                'Salida': item.salida,
                'Saldo': item.saldo,
            }));
        }

        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Mayor Artículo');
        XLSX.writeFile(workbook, `mayor-articulo-${articuloLabel}-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.xlsx`);
    };

  const watchTodosLosPeriodos = form.watch("todosLosPeriodos");
  const watchValorizado = form.watch("valorizado");
  const watchAlmacenId = form.watch("almacenId");

  const saldoFinalValorizado = reportData.length > 0 ? reportData[reportData.length - 1].saldoValorizado : 0;
  
  const selectedAlmacenName = React.useMemo(() => {
    if (!watchAlmacenId) return "Todos";
    const almacen = almacenes.find(a => a.id === watchAlmacenId);
    return almacen ? `${almacen.codigo} - ${almacen.nombre}` : "Todos";
  }, [watchAlmacenId, almacenes]);


  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Mayor por Artículo</h1>
      
      <Card>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <CardHeader>
                    <CardTitle>Generar Informe</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6 items-end">
                     <FormField
                        control={form.control}
                        name="articuloId"
                        render={({ field }) => (
                            <FormItem className="lg:col-span-2"><FormLabel>Artículo</FormLabel><FormControl>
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
                        name="almacenId"
                        render={({ field }) => (
                            <FormItem><FormLabel>Almacén</FormLabel><FormControl>
                               <Combobox
                                    options={almacenes.map(a => ({ value: a.id!, label: `${a.codigo} - ${a.nombre}` }))}
                                    value={field.value}
                                    onChange={field.onChange}
                                    placeholder={loadingAlmacenes ? "Cargando..." : "Todos"}
                                    notfoundtext="No encontrado"
                                    disabled={loadingAlmacenes}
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
                    <div className="flex flex-col gap-2">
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
                    </div>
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
                    <CardTitle>Movimientos del Artículo</CardTitle>
                    <p className="text-sm text-muted-foreground mt-1">
                        Período: {form.watch('todosLosPeriodos') ? 'Todos' : form.watch('periodo')} | Almacén: {selectedAlmacenName}
                    </p>
                </div>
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
                                {watchValorizado && <TableHead className="text-right">Unitario</TableHead>}
                                {watchValorizado && <TableHead className="text-right">Total</TableHead>}
                                {watchValorizado && <TableHead className="text-right">Saldo Valor.</TableHead>}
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
                                     {watchValorizado && <TableCell className="text-right font-mono">{item.unitario.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>}
                                     {watchValorizado && <TableCell className="text-right font-mono">{item.totalMovimiento.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>}
                                     {watchValorizado && <TableCell className="text-right font-mono font-bold">{item.saldoValorizado.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}</TableCell>}
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </ScrollArea>
                )}
            </CardContent>
            {watchValorizado && reportData.length > 0 && (
                 <CardFooter className="flex justify-end font-bold text-lg pt-6">
                    Saldo Final Valorizado: {saldoFinalValorizado.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' })}
                </CardFooter>
            )}
        </Card>
      )}

    </div>
  );
}


    