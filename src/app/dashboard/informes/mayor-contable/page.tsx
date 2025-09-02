
"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { collection, getDocs, query, where, DocumentData, Timestamp } from "firebase/firestore";
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { format } from "date-fns";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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

type ReportData = {
    fecha: Date;
    comprobanteNumero: string;
    terceroNombre: string;
    totalGravado: number;
    totalExento: number;
    totalLinea: number;
    saldo: number;
}

const formSchema = z.object({
  periodo: z.string(),
  todosLosPeriodos: z.boolean().default(false),
  cuentaContableId: z.string().min(1, "Debes seleccionar una cuenta contable."),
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

export default function MayorContablePage() {
    const { toast } = useToast();
    const { company } = useCompany();
    const [reportData, setReportData] = useState<ReportData[]>([]);
    const [loading, setLoading] = useState(false);
    const [showReport, setShowReport] = useState(false);
    const [cuentas, setCuentas] = useState<ComboboxOption[]>([]);
    const [loadingCuentas, setLoadingCuentas] = useState(true);

    const form = useForm<FormData>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            periodo: format(new Date(), "MM/yyyy"),
            cuentaContableId: "",
            todosLosPeriodos: false,
        },
    });

    const fetchCuentas = useCallback(async () => {
        if (!company) return;
        const { db } = getFirebaseInstances(company);
        try {
            const querySnapshot = await getDocs(collection(db, "accounts"));
            const cuentasList = querySnapshot.docs
                .map(doc => doc.data() as Account)
                .sort((a,b) => a.codigo.localeCompare(b.codigo))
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
        
        let allMovements: Omit<ReportData, 'saldo'>[] = [];

        try {
            // 1. Fetch from Compras/Ventas
            const detailCollections = ['DetalleCompra', 'DetalleVenta'];
            for (const detailCollectionName of detailCollections) {
                const q = query(collection(db, detailCollectionName), where("cuentaCodigo", "==", data.cuentaContableId));
                const detailSnapshot = await getDocs(q);
                
                if (!detailSnapshot.empty) {
                    const mainIdField = detailCollectionName === 'DetalleCompra' ? 'compraId' : 'ventaId';
                    const mainCollectionName = detailCollectionName === 'DetalleCompra' ? 'ComprobanteCompra' : 'ComprobanteVenta';
                    const terceroNombreField = detailCollectionName === 'DetalleCompra' ? 'proveedorNombre' : 'clienteNombre';

                    const mainIds = [...new Set(detailSnapshot.docs.map(doc => doc.data()[mainIdField]))];
                    const mainDocs = await fetchDocsInBatches(mainIds, mainCollectionName, 'id', db);
                    const mainDocsMap = new Map(mainDocs.map(doc => [doc.id, doc.data()]));

                    detailSnapshot.forEach(doc => {
                        const detalle = doc.data();
                        const mainDoc = mainDocsMap.get(detalle[mainIdField]);
                        if (mainDoc) {
                             const gravado = (detalle.cantidad || 0) * (detalle.unitario || 0);
                             const exento = detalle.exento || 0;
                             allMovements.push({
                                fecha: mainDoc.fecha.toDate(),
                                comprobanteNumero: mainDoc.numero,
                                terceroNombre: mainDoc[terceroNombreField],
                                totalGravado: gravado,
                                totalExento: exento,
                                totalLinea: gravado + exento,
                            });
                        }
                    });
                }
            }

            // 2. Fetch from MovimientoCostoOP
            const opQuery = query(collection(db, "MovimientoCostoOP"), where("cuentaCodigo", "==", data.cuentaContableId));
            const opSnapshot = await getDocs(opQuery);
            if(!opSnapshot.empty) {
                 const opIds = [...new Set(opSnapshot.docs.map(doc => doc.data().ordenProduccionId))];
                 const opDocs = await fetchDocsInBatches(opIds, "ordenesProduccion", "id", db);
                 const opMap = new Map(opDocs.map(doc => [doc.id, doc.data()]));

                 opSnapshot.forEach(doc => {
                     const mov = doc.data();
                     const op = opMap.get(mov.ordenProduccionId);
                     const costo = (mov.cantidad || 0) * (mov.costoUnitario || 0);
                     allMovements.push({
                         fecha: mov.fecha.toDate(),
                         comprobanteNumero: `OP-${op?.numero || mov.ordenProduccionId.slice(0,4)}`,
                         terceroNombre: op?.descripcion || mov.concepto || 'Costo de Producción',
                         totalGravado: costo,
                         totalExento: 0,
                         totalLinea: costo,
                     });
                 });
            }

            // 3. Filter by period if necessary
            const periodFilteredMovements = data.todosLosPeriodos
                ? allMovements
                : allMovements.filter(mov => {
                    const month = String(mov.fecha.getMonth() + 1).padStart(2, '0');
                    const year = mov.fecha.getFullYear();
                    return `${month}/${year}` === data.periodo;
                });


            // 4. Sort and calculate balance
            const sortedData = periodFilteredMovements.sort((a,b) => a.fecha.getTime() - b.fecha.getTime());

            let saldoAcumulado = 0;
            const finalList = sortedData.map(item => {
                saldoAcumulado += item.totalLinea;
                return { ...item, saldo: saldoAcumulado };
            });
            
            setReportData(finalList);
            if (finalList.length === 0) {
                 toast({ title: "Sin resultados", description: "No se encontraron movimientos para los criterios seleccionados." });
            }
            
        } catch (error) {
            console.error("Error fetching report data: ", error);
            toast({ title: "Error", description: "No se pudo generar el informe.", variant: "destructive" });
        } finally {
            setLoading(false);
        }
    };
    
    const totals = useMemo(() => {
        return reportData.reduce((acc, item) => ({
            totalGravado: acc.totalGravado + item.totalGravado,
            totalExento: acc.totalExento + item.totalExento,
            totalLinea: acc.totalLinea + item.totalLinea,
        }), { totalGravado: 0, totalExento: 0, totalLinea: 0 });
    }, [reportData]);
    
    const formatCurrency = (value: number) => {
        return value.toLocaleString('es-AR', { style: 'currency', currency: 'ARS' });
    }
    
    const handleExportPDF = () => {
        const { periodo, cuentaContableId, todosLosPeriodos } = form.getValues();
        const cuentaNombre = cuentas.find(c => c.value === cuentaContableId)?.label || cuentaContableId;
        const doc = new jsPDF();
        doc.text(`Mayor Contable - ${cuentaNombre}`, 14, 16);
        doc.text(`Período ${todosLosPeriodos ? 'Todos' : periodo}`, 14, 22);
        
        const body = reportData.map(item => [
                format(item.fecha, 'dd/MM/yyyy'),
                item.comprobanteNumero,
                item.terceroNombre,
                formatCurrency(item.totalGravado),
                formatCurrency(item.totalExento),
                formatCurrency(item.totalLinea),
                formatCurrency(item.saldo),
            ]);
            
        (doc as any).autoTable({
            head: [['Fecha', 'Comprobante', 'Tercero', 'Gravado', 'Exento', 'Total', 'Saldo']],
            body: body,
            foot: [['', '', 'TOTALES', formatCurrency(totals.totalGravado), formatCurrency(totals.totalExento), formatCurrency(totals.totalLinea), '']],
            startY: 30,
            styles: { fontSize: 8 },
            footStyles: { fillColor: [244, 244, 244], textColor: 0, fontStyle: 'bold' },
        });

        doc.save(`mayor-contable-${cuentaContableId}-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.pdf`);
    };

    const handleExportExcel = () => {
        const { periodo, todosLosPeriodos, cuentaContableId } = form.getValues();
        const dataToExport = reportData.map(item => ({
            'Fecha': format(item.fecha, 'dd/MM/yyyy'),
            'Comprobante': item.comprobanteNumero,
            'Tercero': item.terceroNombre,
            'Gravado': item.totalGravado,
            'Exento': item.totalExento,
            'Total': item.totalLinea,
            'Saldo': item.saldo,
        }));
        
        dataToExport.push({
            'Fecha': '', 'Comprobante': '', 'Tercero': 'TOTALES',
            'Gravado': totals.totalGravado,
            'Exento': totals.totalExento,
            'Total': totals.totalLinea,
            'Saldo': 0,
        });
        
        const worksheet = XLSX.utils.json_to_sheet(dataToExport);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, 'Mayor Contable');
        XLSX.writeFile(workbook, `mayor-contable-${cuentaContableId}-${todosLosPeriodos ? 'todos' : periodo.replace('/', '-')}.xlsx`);
    };

    const watchTodosLosPeriodos = form.watch("todosLosPeriodos");

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="text-3xl font-bold tracking-tight">Mayor Contable</h1>
      
      <Card>
        <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)}>
                <CardHeader>
                    <CardTitle>Generar Informe</CardTitle>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-end">
                    <FormField
                        control={form.control}
                        name="cuentaContableId"
                        render={({ field }) => (
                            <FormItem><FormLabel>Cuenta Contable</FormLabel><FormControl>
                               <Combobox
                                    options={cuentas}
                                    value={field.value}
                                    onChange={field.onChange}
                                    placeholder="Seleccione una cuenta..."
                                    notfoundtext="No se encontró la cuenta."
                                    disabled={loadingCuentas}
                                />
                            </FormControl><FormMessage /></FormItem>
                        )}
                    />
                    <FormField
                        control={form.control}
                        name="periodo"
                        render={({ field }) => (
                            <FormItem><FormLabel>Período</FormLabel><FormControl>
                                <PeriodoInput value={field.value} onChange={field.onChange} disabled={watchTodosLosPeriodos} />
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
                    Mayor Contable - Período {form.watch('todosLosPeriodos') ? 'Todos' : form.watch('periodo')}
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
                                <TableHead className="text-right">Gravado</TableHead>
                                <TableHead className="text-right">Exento</TableHead>
                                <TableHead className="text-right">Total</TableHead>
                                <TableHead className="text-right">Saldo</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {reportData.map((item, index) => (
                                <TableRow key={index}>
                                    <TableCell>{format(item.fecha, 'dd/MM/yyyy')}</TableCell>
                                    <TableCell>{item.comprobanteNumero}</TableCell>
                                    <TableCell>{item.terceroNombre}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.totalGravado)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.totalExento)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(item.totalLinea)}</TableCell>
                                    <TableCell className="text-right font-mono font-bold">{formatCurrency(item.saldo)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </ScrollArea>
                )}
            </CardContent>
            {reportData.length > 0 && (
                <CardFooter>
                    <div className="w-full font-bold">
                        <Table>
                            <TableBody>
                                <TableRow>
                                    <TableCell className="w-[45%]" colSpan={3}>TOTALES</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(totals.totalGravado)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(totals.totalExento)}</TableCell>
                                    <TableCell className="text-right font-mono">{formatCurrency(totals.totalLinea)}</TableCell>
                                    <TableCell></TableCell>
                                </TableRow>
                            </TableBody>
                        </Table>
                    </div>
                </CardFooter>
            )}
        </Card>
      )}

    </div>
  );
}


    